import { Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../config/prisma';
import { AuthRequest } from '../middlewares/auth.middleware';
import { whatsAppService } from '../services/whatsapp.service';
import { webRateLimitService } from '../services/webRateLimit.service';
import { getChatIO } from '../sockets/chat.gateway';
import { PushNotificationService } from '../services/pushNotification.service';

import dotenv from 'dotenv';
dotenv.config();

const getJwtSecret = () => process.env.JWT_SECRET || 'rakna_super_secret_jwt_key_2026_veritag';

export const getPublicScanBaseUrl = (req?: any): string => {
  if (process.env.PUBLIC_WEB_URL && process.env.PUBLIC_WEB_URL.trim()) {
    return process.env.PUBLIC_WEB_URL.trim().replace(/\/+$/, '');
  }
  if (process.env.API_BASE_URL && process.env.API_BASE_URL.trim()) {
    return process.env.API_BASE_URL.trim().replace(/\/+$/, '');
  }
  if (req) {
    const host = (req.get && (req.get('x-forwarded-host') || req.get('host'))) || '';
    if (host.includes('rakna.tech')) {
      return 'https://rakna.tech';
    }
  }
  if (process.env.NODE_ENV === 'development') {
    return 'http://localhost:5000';
  }
  return 'https://rakna.tech';
};

export const syncTagsQrCodesToProduction = async (): Promise<void> => {
  try {
    const serverBaseUrl = getPublicScanBaseUrl();
    const tags = await prisma.tag.findMany({
      select: { id: true, tagCode: true },
    });
    for (const tag of tags) {
      const cleanCode = tag.tagCode.replace(/^#/, '');
      const scanUrl = `${serverBaseUrl}/t/${encodeURIComponent(cleanCode)}`;
      const qrSvg = await QRCode.toString(scanUrl, {
        type: 'svg',
        width: 140,
        margin: 1,
        color: { dark: '#000000', light: '#FFFFFF' },
      });
      await prisma.tag.update({
        where: { id: tag.id },
        data: { qrCodeSvg: qrSvg },
      });
    }
    if (tags.length > 0) {
      console.log(`[TAGS-SYNC] Synced ${tags.length} tag QR codes to production URL: ${serverBaseUrl}`);
    }
  } catch (err: any) {
    console.error('[TAGS-SYNC] Error updating tags QR codes:', err?.message || err);
  }
};

let lastBroadcastTimestamp = 0;
const BROADCAST_COOLDOWN_MS = 20 * 1000; // فترة تهدئة 20 ثانية بين كل إشعار عام لحماية السيرفر

export class AdminController {
  /**
   * تسجيل دخول مشرفي لوحة التحكم
   */
  static async login(req: Request, res: Response): Promise<void> {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        res.status(400).json({ success: false, message: 'البريد الإلكتروني وكلمة المرور مطلوبان' });
        return;
      }

      let admin = await prisma.adminUser.findUnique({
        where: { email: email.trim().toLowerCase() },
      });

      // Auto-bootstrap initial Super Admin if the database is newly initialized
      if (!admin) {
        const totalAdmins = await prisma.adminUser.count();
        const normalizedEmail = email.trim().toLowerCase();
        if (totalAdmins === 0 && (normalizedEmail === 'admin@rakna.app' || normalizedEmail === 'admin@rakna.tech')) {
          const defaultHash = await bcrypt.hash('Admin@123456', 10);
          admin = await prisma.adminUser.create({
            data: {
              email: normalizedEmail,
              name: 'مدير النظام (Super Admin)',
              passwordHash: defaultHash,
              role: 'SUPER_ADMIN',
              isActive: true,
            },
          });
          console.log('[ADMIN] Auto-seeded initial Super Admin user:', admin.email);
        }
      }

      if (!admin || !admin.isActive) {
        res.status(401).json({ success: false, message: 'بيانات الدخول غير صحيحة أو الحساب معطل' });
        return;
      }

      const isMatch = await bcrypt.compare(password, admin.passwordHash);
      if (!isMatch) {
        res.status(401).json({ success: false, message: 'بيانات الدخول غير صحيحة' });
        return;
      }

      const token = jwt.sign(
        { id: admin.id, email: admin.email, role: admin.role, name: admin.name },
        getJwtSecret(),
        { expiresIn: '7d' }
      );

      res.json({
        success: true,
        message: 'تم تسجيل الدخول بنجاح إلى لوحة التحكم',
        token,
        admin: {
          id: admin.id,
          email: admin.email,
          name: admin.name,
          role: admin.role,
        },
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تسجيل دخول المسؤول' });
    }
  }

  /**
   * إحصائيات ومؤشرات الأداء اللحظية للوحة التحكم (KPIs)
   */
  static async getStats(req: AuthRequest, res: Response): Promise<void> {
    try {
      const [
        totalUsers,
        totalCars,
        activeCars,
        totalTags,
        activeTags,
        inStockTags,
        totalOrders,
        pendingOrders,
        totalScans,
        revenueAgg,
      ] = await Promise.all([
        prisma.user.count(),
        prisma.car.count(),
        prisma.car.count({ where: { isActivated: true, isTagActive: true } }),
        prisma.tag.count(),
        prisma.tag.count({ where: { status: 'ACTIVE' } }),
        prisma.tag.count({ where: { status: 'IN_STOCK' } }),
        prisma.order.count({ where: { status: { not: 'CANCELLED' } } }),
        prisma.order.count({ where: { status: 'PENDING' } }),
        prisma.tagScanLog.count(),
        prisma.order.aggregate({
          where: { status: { not: 'CANCELLED' } },
          _sum: { totalPrice: true },
        }),
      ]);

      const totalRevenue = revenueAgg._sum.totalPrice || 0;

      res.json({
        success: true,
        stats: {
          users: { total: totalUsers },
          cars: { total: totalCars, active: activeCars },
          tags: { total: totalTags, active: activeTags, inStock: inStockTags },
          orders: { total: totalOrders, pending: pendingOrders, totalRevenue },
          scans: { total: totalScans },
        },
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب إحصائيات لوحة التحكم' });
    }
  }

  /**
   * وحدة توليد دفعات الـ Tags للمطابع (Batch Tag Generator)
   */
  static async generateTagsBatch(req: AuthRequest, res: Response): Promise<void> {
    try {
      const rawCount = req.body.count ?? req.body.quantity;
      const rawBatch = typeof (req.body.batchName || req.body.batchNumber) === 'string'
        ? (req.body.batchName || req.body.batchNumber).trim()
        : '';
      const amount = Math.min(Math.max(parseInt(rawCount) || 10, 1), 500); // 1 to 500 per batch
      const type = req.body.tagType === 'NANO_GLASS' ? 'NANO_GLASS' : 'TRUNK_BADGE';
      const hasNfc = req.body.techType === 'QR_ONLY' || req.body.hasNfc === false ? false : true;
      const techType = hasNfc ? 'NFC_QR' : 'QR_ONLY';
      const batchNumber = rawBatch || `BATCH-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
      const withCodes = req.body.generatePairedCodes === true;

      const createdTags: any[] = [];

      for (let i = 0; i < amount; i++) {
        // Generate random alphanumeric 4-digit code e.g. #A782 or #RK92
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let randomCode = '';
        for (let j = 0; j < 4; j++) {
          randomCode += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        const tagCode = `#${randomCode}`;

        // Ensure unique tag code
        const exists = await prisma.tag.findUnique({ where: { tagCode } });
        if (exists) {
          i--;
          continue;
        }

        let activationCodeStr: string | null = null;
        if (withCodes) {
          const numPart = Math.floor(1000 + Math.random() * 9000);
          const alphaPart = chars.charAt(Math.floor(Math.random() * chars.length)) + chars.charAt(Math.floor(Math.random() * chars.length));
          activationCodeStr = `ACT-${numPart}-${alphaPart}`;
          const actExists = await prisma.activationCode.findUnique({ where: { code: activationCodeStr } });
          if (actExists) {
            i--;
            continue;
          }

          await prisma.activationCode.create({
            data: {
              code: activationCodeStr,
              isRedeemed: false,
              batchNumber,
            },
          });
        }

        const secretToken = `sec_${uuidv4().replace(/-/g, '')}`;
        // Generate printable QR Code SVG pointing to the Web Chat Page
        const cleanCodeWithoutHash = tagCode.replace(/^#/, '');
        const serverBaseUrl = getPublicScanBaseUrl(req);
        const scanUrl = `${serverBaseUrl}/t/${encodeURIComponent(cleanCodeWithoutHash)}`;
        const qrSvg = await QRCode.toString(scanUrl, {
          type: 'svg',
          width: 140,
          margin: 1,
          color: { dark: '#000000', light: '#FFFFFF' },
        });

        // Create tag (no activationCode field in tags table)
        const tag = await prisma.tag.create({
          data: {
            tagCode,
            secretToken,
            tagType: type,
            hasNfc,
            status: 'IN_STOCK',
            batchNumber,
            qrCodeSvg: qrSvg,
          },
        });

        createdTags.push({
          id: tag.id,
          tagCode: tag.tagCode,
          activationCode: activationCodeStr,
          tagType: tag.tagType,
          hasNfc: tag.hasNfc,
          techType,
          status: tag.status,
          batchNumber: tag.batchNumber,
          isPrinted: tag.isPrinted,
          printedAt: tag.printedAt,
          printCount: tag.printCount,
          scanUrl,
          qrCodeSvg: tag.qrCodeSvg,
        });
      }

      if (createdTags.length > 0) {
        await prisma.tagBatch.upsert({
          where: { batchNumber },
          create: { batchNumber, tagType: type, techType, isPrinted: false },
          update: { isPrinted: false, techType },
        });
      }

      res.status(201).json({
        success: true,
        message: `تم توليد ${createdTags.length} ملصق Tag (${hasNfc ? 'NFC + QR' : 'QR فقط'}) بنجاح للدفعة (${batchNumber})`,
        batchNumber,
        hasNfc,
        techType,
        count: createdTags.length,
        tags: createdTags,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر توليد دفعة الـ Tags' });
    }
  }

  /**
   * وحدة توليد دفعات أكواد التفعيل لكرت الباكدج (Activation Codes Generator)
   */
  static async generateActivationCodesBatch(req: AuthRequest, res: Response): Promise<void> {
    try {
      const rawCount = req.body.count ?? req.body.quantity;
      const rawBatch = req.body.batchName || req.body.batchNumber;
      const amount = Math.min(Math.max(parseInt(rawCount) || 10, 1), 500);
      const batchNumber = rawBatch || `ACT-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;

      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const createdCodes: any[] = [];

      for (let i = 0; i < amount; i++) {
        const numPart = Math.floor(1000 + Math.random() * 9000);
        const a1 = chars.charAt(Math.floor(Math.random() * chars.length));
        const a2 = chars.charAt(Math.floor(Math.random() * chars.length));
        const code = `ACT-${numPart}-${a1}${a2}`;

        const exists = await prisma.activationCode.findUnique({ where: { code } });
        if (exists) {
          i--;
          continue;
        }

        const act = await prisma.activationCode.create({
          data: {
            code,
            isRedeemed: false,
            batchNumber,
          },
        });

        createdCodes.push(act);
      }

      res.status(201).json({
        success: true,
        message: `تم توليد ${createdCodes.length} كود تفعيل جديد بنجاح للدفعة (${batchNumber})`,
        batchNumber,
        count: createdCodes.length,
        codes: createdCodes,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر توليد دفعة أكواد التفعيل' });
    }
  }

  /**
   * استعراض قائمة الـ Tags في لوحة التحكم مع البحث والفلترة
   */
  static async listTags(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { status, type, search } = req.query;

      let whereClause: any = {};
      if (status && typeof status === 'string' && status !== 'ALL') {
        whereClause.status = status;
      }
      if (type && typeof type === 'string' && type !== 'ALL') {
        whereClause.tagType = type;
      }
      if (search && typeof search === 'string') {
        whereClause.tagCode = { contains: search.trim() };
      }

      const tags = await prisma.tag.findMany({
        where: whereClause,
        include: {
          user: { select: { name: true, phone: true } },
          car: { select: { brand: true, model: true, colorName: true, plateNumber: true } },
          activationCode: { select: { code: true, isRedeemed: true, redeemedAt: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 2000,
      });

      const serverBaseUrl = getPublicScanBaseUrl(req);
      const formattedTags = await Promise.all(
        tags.map(async (t: any) => {
          const cleanCodeWithoutHash = (t.tagCode || '').replace(/^#/, '');
          const scanUrl = `${serverBaseUrl}/t/${encodeURIComponent(cleanCodeWithoutHash)}`;
          let qrCodeSvg = t.qrCodeSvg;
          if (!qrCodeSvg) {
            qrCodeSvg = await QRCode.toString(scanUrl, {
              type: 'svg',
              width: 140,
              margin: 1,
              color: { dark: '#000000', light: '#FFFFFF' },
            });
            prisma.tag.update({ where: { id: t.id }, data: { qrCodeSvg } }).catch(() => {});
          }

          return {
            ...t,
            scanUrl,
            qrCodeSvg,
            activationCode: t.activationCode?.code || null,
            isRedeemed: t.activationCode?.isRedeemed || false,
            redeemedAt: t.activationCode?.redeemedAt || null,
          };
        })
      );

      res.json({ success: true, count: formattedTags.length, tags: formattedTags });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب ملصقات الـ Tags' });
    }
  }

  /**
   * استعراض كافة دفعات الـ Tags مجمعة كل دفعة على حدة مع حالة الطباعة
   */
  static async listBatches(req: AuthRequest, res: Response): Promise<void> {
    try {
      const [allTags, batchMetas] = await Promise.all([
        prisma.tag.findMany({
          include: {
            user: { select: { name: true, phone: true } },
            car: { select: { brand: true, model: true, colorName: true, plateNumber: true } },
            activationCode: { select: { code: true, isRedeemed: true, redeemedAt: true } },
          },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.tagBatch.findMany(),
      ]);

      const metaMap = new Map<string, any>();
      for (const m of batchMetas) {
        metaMap.set(m.batchNumber, m);
      }

      const serverBaseUrl = getPublicScanBaseUrl(req);
      const formattedTags = await Promise.all(
        allTags.map(async (t: any) => {
          const cleanCodeWithoutHash = (t.tagCode || '').replace(/^#/, '');
          const scanUrl = `${serverBaseUrl}/t/${encodeURIComponent(cleanCodeWithoutHash)}`;
          let qrCodeSvg = t.qrCodeSvg;
          if (!qrCodeSvg) {
            qrCodeSvg = await QRCode.toString(scanUrl, {
              type: 'svg',
              width: 140,
              margin: 1,
              color: { dark: '#000000', light: '#FFFFFF' },
            });
            prisma.tag.update({ where: { id: t.id }, data: { qrCodeSvg } }).catch(() => {});
          }

          return {
            ...t,
            scanUrl,
            qrCodeSvg,
            activationCode: t.activationCode?.code || null,
            isRedeemed: t.activationCode?.isRedeemed || false,
            redeemedAt: t.activationCode?.redeemedAt || null,
          };
        })
      );

      const groups = new Map<string, any[]>();
      for (const t of formattedTags) {
        const key = (t.batchNumber || '').trim() || 'UNBATCHED';
        if (!groups.has(key)) {
          groups.set(key, []);
        }
        groups.get(key)!.push(t);
      }

      const batches = Array.from(groups.entries()).map(([batchNumber, tags]) => {
        const meta = metaMap.get(batchNumber);
        const totalCount = tags.length;
        const inStockCount = tags.filter((t) => t.status === 'IN_STOCK').length;
        const activeCount = tags.filter((t) => t.status === 'ACTIVE').length;
        const printedTagsCount = tags.filter((t) => t.isPrinted).length;
        const unprintedTagsCount = totalCount - printedTagsCount;

        const types = new Set(tags.map((t) => t.tagType));
        const tagType = types.size > 1 ? 'MIXED' : (tags[0]?.tagType || meta?.tagType || 'TRUNK_BADGE');

        const nfcCount = tags.filter((t) => t.hasNfc !== false).length;
        const qrOnlyCount = tags.filter((t) => t.hasNfc === false).length;
        const techType =
          nfcCount > 0 && qrOnlyCount > 0
            ? 'MIXED'
            : qrOnlyCount > 0
              ? 'QR_ONLY'
              : (meta?.techType || 'NFC_QR');

        const latestTagPrintedAt = tags
          .map((t) => (t.printedAt ? new Date(t.printedAt).getTime() : 0))
          .reduce((a, b) => Math.max(a, b), 0);

        const earliestCreatedAt = tags
          .map((t) => new Date(t.createdAt).getTime())
          .reduce((a, b) => Math.min(a, b), Date.now());

        const isPrinted = Boolean(meta?.isPrinted) || (totalCount > 0 && printedTagsCount === totalCount);

        return {
          batchNumber,
          tagType,
          techType,
          nfcCount,
          qrOnlyCount,
          totalCount,
          inStockCount,
          activeCount,
          printedTagsCount,
          unprintedTagsCount,
          isPrinted,
          printedAt: meta?.printedAt || (latestTagPrintedAt ? new Date(latestTagPrintedAt).toISOString() : null),
          printCount: meta?.printCount || (isPrinted ? 1 : 0),
          createdAt: meta?.createdAt || new Date(earliestCreatedAt).toISOString(),
          tags,
        };
      });

      batches.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      res.json({ success: true, count: batches.length, batches });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب دفعات الـ Tags' });
    }
  }

  /**
   * تحديث حالة الطباعة لدفعة كاملة أو ملصقات محددة داخل الدفعة
   */
  static async markTagsPrinted(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { batchNumber, tagIds, markFullBatch, printed } = req.body || {};
      const isPrinted = printed !== false;
      const now = isPrinted ? new Date() : null;

      if (Array.isArray(tagIds) && tagIds.length > 0) {
        await prisma.tag.updateMany({
          where: { id: { in: tagIds } },
          data: isPrinted
            ? { isPrinted: true, printedAt: now, printCount: { increment: 1 } }
            : { isPrinted: false, printedAt: null, printCount: 0 },
        });
      }

      if (batchNumber && typeof batchNumber === 'string' && batchNumber.trim() && batchNumber !== 'UNBATCHED') {
        const cleanBatch = batchNumber.trim();
        if (markFullBatch) {
          if (!Array.isArray(tagIds) || tagIds.length === 0) {
            await prisma.tag.updateMany({
              where: { batchNumber: cleanBatch },
              data: isPrinted
                ? { isPrinted: true, printedAt: now, printCount: { increment: 1 } }
                : { isPrinted: false, printedAt: null, printCount: 0 },
            });
          }

          await prisma.tagBatch.upsert({
            where: { batchNumber: cleanBatch },
            create: {
              batchNumber: cleanBatch,
              isPrinted,
              printedAt: now,
              printCount: isPrinted ? 1 : 0,
            },
            update: isPrinted
              ? { isPrinted: true, printedAt: now, printCount: { increment: 1 } }
              : { isPrinted: false, printedAt: null, printCount: 0 },
          });
        } else {
          const [totalInBatch, printedInBatch] = await Promise.all([
            prisma.tag.count({ where: { batchNumber: cleanBatch } }),
            prisma.tag.count({ where: { batchNumber: cleanBatch, isPrinted: true } }),
          ]);
          const allPrinted = totalInBatch > 0 && printedInBatch === totalInBatch;
          await prisma.tagBatch.upsert({
            where: { batchNumber: cleanBatch },
            create: {
              batchNumber: cleanBatch,
              isPrinted: allPrinted,
              printedAt: allPrinted ? now : null,
              printCount: allPrinted ? 1 : 0,
            },
            update: {
              isPrinted: allPrinted,
              ...(allPrinted ? { printedAt: now, printCount: { increment: 1 } } : {}),
            },
          });
        }
      }

      res.json({
        success: true,
        message: isPrinted ? 'تم تسجيل علامة الطباعة بنجاح ✅' : 'تم إلغاء علامة الطباعة',
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تحديث حالة الطباعة' });
    }
  }

  /**
   * استعراض كافة أكواد التفعيل
   */
  static async listActivationCodes(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { status, search } = req.query;
      let whereClause: any = {};
      if (status === 'REDEEMED') {
        whereClause.isRedeemed = true;
      } else if (status === 'FRESH') {
        whereClause.isRedeemed = false;
      }
      if (search && typeof search === 'string') {
        whereClause.code = { contains: search.trim() };
      }

      const codes = await prisma.activationCode.findMany({
        where: whereClause,
        include: {
          usedOnTag: {
            select: {
              tagCode: true,
              tagType: true,
              status: true,
              car: {
                select: {
                  brand: true,
                  model: true,
                  plateNumber: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });

      res.json({ success: true, count: codes.length, codes });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب أكواد التفعيل' });
    }
  }

  /**
   * استعراض كافة طلبات المتجر مع الفلترة وتحديث الحالات
   */
  static async listOrders(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { status } = req.query;
      let whereClause: any = {};
      if (status && typeof status === 'string' && status !== 'ALL') {
        whereClause.status = status;
      }

      const orders = await prisma.order.findMany({
        where: whereClause,
        include: { items: true },
        orderBy: { createdAt: 'desc' },
      });

      res.json({ success: true, orders });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب الطلبات' });
    }
  }

  /**
   * تحديث حالة طلب الشحن
   */
  static async updateOrderStatus(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const { status } = req.body;

      if (!['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'].includes(status)) {
        res.status(400).json({ success: false, message: 'حالة الطلب غير صالحة' });
        return;
      }

      const order = await prisma.order.update({
        where: { id },
        data: { status },
      });

      // ── إرسال إشعار فوري للعميل على التطبيق عند تحديث حالة طلبه ──
      if (order.userId) {
        try {
          let notifTitle = `تحديث حالة طلبك (${order.orderNumber})`;
          let notifMessage = `تم تحديث حالة طلب الشراء الخاص بك إلى: ${status}`;

          switch (status) {
            case 'PROCESSING':
              notifTitle = `طلبك قيد التجهيز الآن 📦 (${order.orderNumber})`;
              notifMessage = `تم تأكيد طلبك وجارٍ تجهيز ملصق Rakna Tag الخاص بك للشحن إلى ${order.governorate}.`;
              break;
            case 'SHIPPED':
              notifTitle = `طلبك في الطريق إليك 🚚 (${order.orderNumber})`;
              notifMessage = `تم تسليم شحنتك لمندوب التوصيل في محافظة ${order.governorate}، وسيتواصل معك قريباً للتسليم.`;
              break;
            case 'DELIVERED':
              notifTitle = `تم توصيل واستلام طلبك بنجاح 🎉 (${order.orderNumber})`;
              notifMessage = `شكراً لثقتك بركنة! يمكنك الآن مسح كود التفعيل المرفق داخل العلبة وتفعيل ملصقك فوراً.`;
              break;
            case 'CANCELLED':
              notifTitle = `تم إلغاء الطلب (${order.orderNumber})`;
              notifMessage = `تم إلغاء طلب الشراء الخاص بك. إذا كان لديك أي استفسار يرجى التواصل مع فريق الدعم الفني.`;
              break;
            case 'PENDING':
              notifTitle = `طلبك قيد المراجعة (${order.orderNumber})`;
              notifMessage = `تم تسجيل طلبك وهو الآن قيد المراجعة من فريق المبيعات.`;
              break;
          }

          await prisma.notification.create({
            data: {
              userId: order.userId,
              type: 'SYSTEM',
              title: notifTitle,
              message: notifMessage,
              actionLabel: 'تفاصيل الطلب',
            },
          });
        } catch (notifErr) {
          console.error('Failed to create in-app notification for order:', notifErr);
        }
      }

      res.json({
        success: true,
        message: 'تم تحديث حالة الطلب بنجاح وإرسال إشعار فوري للعميل على التطبيق 🔔',
        order,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تحديث حالة الطلب' });
    }
  }

  /**
   * حذف طلب محدد نهائياً
   */
  static async deleteOrder(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      await prisma.orderItem.deleteMany({ where: { orderId: id } });
      await prisma.order.delete({ where: { id } });
      res.json({ success: true, message: 'تم حذف الطلب بنجاح 🗑️' });
    } catch (error) {
      console.error('Failed to delete order:', error);
      res.status(500).json({ success: false, message: 'تعذر حذف الطلب' });
    }
  }

  /**
   * مسح وتصفير كافة طلبات وإيرادات المتجر
   */
  static async clearAllOrders(req: AuthRequest, res: Response): Promise<void> {
    try {
      await prisma.orderItem.deleteMany({});
      await prisma.order.deleteMany({});
      res.json({ success: true, message: 'تم تصفير الإيرادات ومسح كافة الطلبات بنجاح 🗑️' });
    } catch (error) {
      console.error('Failed to clear all orders:', error);
      res.status(500).json({ success: false, message: 'تعذر مسح طلبات وإيرادات المتجر' });
    }
  }

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   * إدارة محافظات ومناطق التوصيل (Shipping & Delivery Governorates)
   * ─────────────────────────────────────────────────────────────────────────────
   */
  static async listGovernorates(req: AuthRequest, res: Response): Promise<void> {
    try {
      const governorates = await prisma.governorate.findMany({
        orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
      });

      // Get order count per governorate for analytics
      const orderCounts = await prisma.order.groupBy({
        by: ['governorate'],
        _count: { id: true },
      });

      const countMap: Record<string, number> = {};
      for (const oc of orderCounts) {
        countMap[oc.governorate] = oc._count.id;
      }

      const enriched = governorates.map((g) => ({
        ...g,
        ordersCount: countMap[g.nameAr] || 0,
      }));

      res.json({ success: true, governorates: enriched });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب محافظات التوصيل' });
    }
  }

  static async createGovernorate(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { nameAr, nameEn, shippingFee, deliveryTime, isActive, sortOrder } = req.body;

      if (!nameAr || !nameEn) {
        res.status(400).json({ success: false, message: 'الاسم بالعربية والإنجليزية مطلوب' });
        return;
      }

      const existing = await prisma.governorate.findUnique({
        where: { nameAr: nameAr.trim() },
      });

      if (existing) {
        res.status(409).json({ success: false, message: 'هذه المحافظة مسجلة مسبقاً' });
        return;
      }

      const gov = await prisma.governorate.create({
        data: {
          nameAr: nameAr.trim(),
          nameEn: nameEn.trim(),
          shippingFee: parseFloat(shippingFee) || 0,
          deliveryTime: (deliveryTime && deliveryTime.trim()) || 'خلال 24-48 ساعة',
          isActive: isActive !== false,
          sortOrder: parseInt(sortOrder) || 0,
        },
      });

      res.status(201).json({ success: true, message: 'تمت إضافة المحافظة بنجاح', governorate: gov });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر إضافة المحافظة' });
    }
  }

  static async updateGovernorate(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const { nameAr, nameEn, shippingFee, deliveryTime, isActive, sortOrder } = req.body;

      const data: any = {};
      if (nameAr !== undefined) data.nameAr = nameAr.trim();
      if (nameEn !== undefined) data.nameEn = nameEn.trim();
      if (shippingFee !== undefined) data.shippingFee = parseFloat(shippingFee) || 0;
      if (deliveryTime !== undefined) data.deliveryTime = deliveryTime.trim();
      if (isActive !== undefined) data.isActive = Boolean(isActive);
      if (sortOrder !== undefined) data.sortOrder = parseInt(sortOrder) || 0;

      const gov = await prisma.governorate.update({
        where: { id },
        data,
      });

      res.json({ success: true, message: 'تم تحديث بيانات المحافظة بنجاح', governorate: gov });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تحديث بيانات المحافظة' });
    }
  }

  static async deleteGovernorate(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      await prisma.governorate.delete({ where: { id } });
      res.json({ success: true, message: 'تم حذف المحافظة بنجاح' });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر حذف المحافظة' });
    }
  }

  /**
   * استعراض المستخدمين
   */
  static async listUsers(req: AuthRequest, res: Response): Promise<void> {
    try {
      const users = await prisma.user.findMany({
        include: {
          cars: true,
          tags: true,
          _count: { select: { orders: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });

      res.json({ success: true, users });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب المستخدمين' });
    }
  }

  /**
   * حظر أو فك حظر مستخدم
   */
  static async toggleUserBlock(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const user = await prisma.user.findUnique({ where: { id } });

      if (!user) {
        res.status(404).json({ success: false, message: 'المستخدم غير موجود' });
        return;
      }

      const updated = await prisma.user.update({
        where: { id },
        data: { isBlocked: !user.isBlocked },
      });

      res.json({
        success: true,
        message: updated.isBlocked ? 'تم حظر المستخدم بنجاح' : 'تم فك حظر المستخدم',
        isBlocked: updated.isBlocked,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تعديل حالة الحظر' });
    }
  }

  /**
   * جلب رسائل الـ OTP وصندوق صادر الواتساب المباشر للداشبورد
   */
  static async getWhatsAppOutbox(req: AuthRequest, res: Response): Promise<void> {
    try {
      const messages = whatsAppService.getOutbox();
      const stats = whatsAppService.getStats();
      res.json({ success: true, stats, messages });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب صندوق صادر الواتساب' });
    }
  }

  /**
   * تحديد رسالة كمرسلة أو تحديث حالتها من الداشبورد
   */
  static async markWhatsAppSent(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const updated = whatsAppService.markAsSent(id);
      if (!updated) {
        res.status(404).json({ success: false, message: 'الرسالة غير موجودة' });
        return;
      }
      res.json({ success: true, message: 'تم تحديث حالة الإرسال بنجاح', messageData: updated });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تحديث حالة الرسالة' });
    }
  }

  /**
   * إرسال رسالة واتساب مخصصة لأي رقم من الداشبورد
   */
  static async sendCustomWhatsApp(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { phone, text } = req.body;
      if (!phone || !text) {
        res.status(400).json({ success: false, message: 'رقم الهاتف ونص الرسالة مطلوبان' });
        return;
      }
      const cleanPhone = phone.replace(/\D/g, '');
      const encodedText = encodeURIComponent(text);
      const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodedText}`;
      const whatsappWebUrl = `https://web.whatsapp.com/send?phone=${cleanPhone}&text=${encodedText}`;

      // Also queue in service for tracking
      whatsAppService.queueOtpMessage(phone, 'CUSTOM');

      res.json({
        success: true,
        message: 'تم تجهيز رابط الواتساب بنجاح',
        whatsappUrl,
        whatsappWebUrl,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تجهيز رسالة الواتساب' });
    }
  }

  /**
   * جلب إعدادات بوابة الواتساب
   */
  static async getWhatsAppConfig(req: AuthRequest, res: Response): Promise<void> {
    try {
      const config = whatsAppService.getConfig(false);
      res.json({ success: true, config });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب إعدادات الواتساب' });
    }
  }

  /**
   * تحديث إعدادات ومفاتيح بوابة الواتساب من الداشبورد
   */
  static async updateWhatsAppConfig(req: AuthRequest, res: Response): Promise<void> {
    try {
      const updated = whatsAppService.saveConfig(req.body);
      res.json({
        success: true,
        message: 'تم تحديث وحفظ إعدادات بوابة الواتساب بنجاح ⚡',
        config: updated,
      });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || 'تعذر حفظ الإعدادات' });
    }
  }

  /**
   * اختبار الاتصال وإرسال كود OTP تجريبي للتحقق من المفاتيح
   */
  static async testWhatsAppGateway(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { phone } = req.body;
      if (!phone) {
        res.status(400).json({ success: false, message: 'رقم الهاتف مطلوب للاختبار' });
        return;
      }
      const result = await whatsAppService.sendTestOtp(phone);
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || 'خطأ أثناء اختبار البوابة' });
    }
  }

  /**
   * إعادة محاولة إرسال رسالة من الصندوق
   */
  static async resendWhatsAppMessage(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const result = await whatsAppService.resendMessage(id);
      if (!result) {
        res.status(404).json({ success: false, message: 'الرسالة غير موجودة' });
        return;
      }
      res.json({ success: true, message: 'تمت محاولة إعادة الإرسال', messageData: result });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || 'تعذر إعادة الإرسال' });
    }
  }

  /**
   * جلب رمز الـ QR Code الخاص بـ Green-API لمسحه بهاتف الأدمن
   */
  static async getWhatsAppQrCode(req: AuthRequest, res: Response): Promise<void> {
    try {
      const qrData = await whatsAppService.getQrCode();
      const state = await whatsAppService.getStateInstance();
      res.json({ success: true, qrData, state });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || 'تعذر جلب رمز QR' });
    }
  }

  /**
   * فحص حالة الحساب في Green-API
   */
  static async getWhatsAppState(req: AuthRequest, res: Response): Promise<void> {
    try {
      const state = await whatsAppService.getStateInstance();
      res.json({ success: true, state });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || 'تعذر فحص حالة الاتصال' });
    }
  }

  /**
   * إعادة تشغيل النسخة في Green-API
   */
  static async rebootWhatsApp(req: AuthRequest, res: Response): Promise<void> {
    try {
      const result = await whatsAppService.rebootInstance();
      res.json({ success: true, result });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || 'تعذر إعادة التشغيل' });
    }
  }

  /**
   * تسجيل خروج الرقم لربط هاتف جديد
   */
  static async logoutWhatsApp(req: AuthRequest, res: Response): Promise<void> {
    try {
      const result = await whatsAppService.logoutInstance();
      res.json({ success: true, result });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || 'تعذر تسجيل الخروج' });
    }
  }

  // ═════════════════════════════════════════════════════════════════
  // 🎧 خدمة العملاء والدعم الفني (LIVE CUSTOMER SUPPORT DESK)
  // ═════════════════════════════════════════════════════════════════

  // ═════════════════════════════════════════════════════════════════
  // 🎧 خدمة العملاء والدعم الفني (LIVE CUSTOMER SUPPORT DESK)
  // ═════════════════════════════════════════════════════════════════

  /**
   * جلب كافة محادثات وتذاكر الدعم الفني (النشطة والمغلقة)
   */
  static async getSupportThreads(req: AuthRequest, res: Response): Promise<void> {
    try {
      // ربط أي رسائل قديمة لا ترتبط بتذكرة
      const orphanMessages = await prisma.supportMessage.findMany({
        where: { ticketId: null },
      });

      if (orphanMessages.length > 0) {
        const userIds = [...new Set(orphanMessages.map((m) => m.userId))];
        for (const uid of userIds) {
          let ticket = await prisma.supportTicket.findFirst({
            where: { userId: uid, status: 'OPEN' },
          });
          if (!ticket) {
            ticket = await prisma.supportTicket.create({
              data: { userId: uid, status: 'OPEN' },
            });
          }
          await prisma.supportMessage.updateMany({
            where: { userId: uid, ticketId: null },
            data: { ticketId: ticket.id },
          });
        }
      }

      // جلب جميع تذاكر الدعم الفني
      const tickets = await prisma.supportTicket.findMany({
        include: {
          user: {
            include: { cars: true },
          },
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
        orderBy: { updatedAt: 'desc' },
      });

      const threads = await Promise.all(
        tickets.map(async (t) => {
          const unreadCount = await prisma.supportMessage.count({
            where: {
              ticketId: t.id,
              senderType: 'USER',
              isRead: false,
            },
          });
          const lastMsg = t.messages[0];

          return {
            ticketId: t.id,
            ticketStatus: t.status, // OPEN or CLOSED
            closedAt: t.closedAt,
            closedBy: t.closedBy,
            createdAt: t.createdAt,
            updatedAt: t.updatedAt,
            userId: t.user.id,
            userName: t.user.name,
            phone: t.user.phone,
            isBlocked: t.user.isBlocked,
            carsCount: t.user.cars.length,
            carsDisplay: t.user.cars.map((c) => `${c.brand} ${c.model}`).join('، ') || 'بدون سيارات',
            lastMessage: lastMsg?.content || 'صورة مرفقة',
            lastMessageTime: lastMsg?.createdAt || t.updatedAt || t.createdAt,
            unreadCount,
          };
        })
      );

      // فرز المحادثات: الأحدث تفاعلاً أولاً
      threads.sort((a, b) => new Date(b.lastMessageTime).getTime() - new Date(a.lastMessageTime).getTime());

      res.json({ success: true, threads });
    } catch (error) {
      console.error('getSupportThreads error:', error);
      res.status(500).json({ success: false, message: 'تعذر جلب محادثات الدعم الفني' });
    }
  }

  /**
   * جلب كافة رسائل محادثة دعم فني لمستخدم أو تذكرة محددة
   */
  static async getSupportThreadMessages(req: AuthRequest, res: Response): Promise<void> {
    try {
      const threadId = (req.params.threadId || req.params.userId) as string;

      // محاولة البحث بالمعرف كتذكرة أولاً
      let ticket = await prisma.supportTicket.findUnique({
        where: { id: threadId },
        include: {
          user: { include: { cars: true } },
        },
      });

      // إذا لم تكن تذكرة، البحث بالمعرف كمعرف مستخدم
      if (!ticket) {
        const user = await prisma.user.findUnique({
          where: { id: threadId },
          include: { cars: true },
        });

        if (!user) {
          res.status(404).json({ success: false, message: 'المحادثة أو المستخدم غير موجود' });
          return;
        }

        // البحث عن أحدث تذكرة للمستخدم (مفتوحة أو مغلقة)
        ticket = await prisma.supportTicket.findFirst({
          where: { userId: user.id },
          orderBy: { createdAt: 'desc' },
          include: {
            user: { include: { cars: true } },
          },
        });

        // إذا لم تكن هناك أي تذكرة للمستخدم، إنشاء تذكرة مفتوحة
        if (!ticket) {
          ticket = await prisma.supportTicket.create({
            data: { userId: user.id, status: 'OPEN' },
            include: {
              user: { include: { cars: true } },
            },
          });
        }
      }

      // جلب جميع رسائل التذكرة
      const messages = await prisma.supportMessage.findMany({
        where: { ticketId: ticket.id },
        orderBy: { createdAt: 'asc' },
      });

      // تحديد رسائل العميل في هذه التذكرة كمقروءة للدعم الفني
      await prisma.supportMessage.updateMany({
        where: {
          ticketId: ticket.id,
          senderType: 'USER',
          isRead: false,
        },
        data: { isRead: true },
      });

      res.json({
        success: true,
        ticket: {
          id: ticket.id,
          status: ticket.status,
          closedAt: ticket.closedAt,
          closedBy: ticket.closedBy,
          createdAt: ticket.createdAt,
        },
        user: {
          id: ticket.user.id,
          name: ticket.user.name,
          phone: ticket.user.phone,
          isBlocked: ticket.user.isBlocked,
          cars: ticket.user.cars,
        },
        messages,
      });
    } catch (error) {
      console.error('getSupportThreadMessages error:', error);
      res.status(500).json({ success: false, message: 'تعذر جلب رسائل المحادثة' });
    }
  }

  /**
   * إرسال رد من فريق الدعم الفني إلى العميل
   * يتم منع الإرسال إذا كانت المحادثة مغلقة
   */
  static async replySupportThread(req: AuthRequest, res: Response): Promise<void> {
    try {
      const threadId = (req.params.threadId || req.params.userId) as string;
      const { content, imageUrl } = req.body;

      if (!content || !content.trim()) {
        res.status(400).json({ success: false, message: 'نص الرد مطلوب' });
        return;
      }

      // البحث عن التذكرة بالمعرف
      let ticket = await prisma.supportTicket.findUnique({
        where: { id: threadId },
      });

      // إذا لم يكن معرف تذكرة، البحث عن تذكرة المستخدم المفتوحة
      if (!ticket) {
        ticket = await prisma.supportTicket.findFirst({
          where: { userId: threadId, status: 'OPEN' },
          orderBy: { createdAt: 'desc' },
        });

        // إذا لم توجد تذكرة مفتوحة، ابحث عن أحدث تذكرة مغلقة للتأكد
        if (!ticket) {
          ticket = await prisma.supportTicket.findFirst({
            where: { userId: threadId },
            orderBy: { createdAt: 'desc' },
          });
        }
      }

      if (!ticket) {
        res.status(404).json({ success: false, message: 'تذكرة الدعم الفني غير موجودة' });
        return;
      }

      // التحقق من حالة المحادثة
      if (ticket.status === 'CLOSED') {
        res.status(400).json({
          success: false,
          message: 'هذه المحادثة مغلقة ومؤرشفة. لا يمكن إرسال ردود جديدة عليها 🔒',
        });
        return;
      }

      const message = await prisma.supportMessage.create({
        data: {
          userId: ticket.userId,
          ticketId: ticket.id,
          senderType: 'SUPPORT',
          content: content.trim(),
          imageUrl: imageUrl || null,
        },
      });

      await prisma.supportTicket.update({
        where: { id: ticket.id },
        data: { updatedAt: new Date() },
      });

      await prisma.notification.create({
        data: {
          userId: ticket.userId,
          type: 'SYSTEM',
          title: '💬 رد جديد من خدمة عملاء ركنة',
          message: content.trim().substring(0, 100),
          actionLabel: 'عرض المحادثة',
        },
      });

      res.status(201).json({
        success: true,
        message: 'تم إرسال الرد للعميل بنجاح 🚀',
        data: message,
      });
    } catch (error) {
      console.error('replySupportThread error:', error);
      res.status(500).json({ success: false, message: 'تعذر إرسال الرد للعميل' });
    }
  }

  /**
   * إغلاق وأرشفة محادثة الدعم الفني
   * تظل المحادثة محفوظة في سجلات الإدارة ولكن لا يمكن لأحد الكتابة فيها، وتُمسح من شاشة التطبيق للعميل
   */
  static async closeSupportThread(req: AuthRequest, res: Response): Promise<void> {
    try {
      const threadId = (req.params.threadId || req.params.ticketId || req.params.userId) as string;

      let ticket = await prisma.supportTicket.findUnique({
        where: { id: threadId },
      });

      if (!ticket) {
        ticket = await prisma.supportTicket.findFirst({
          where: { userId: threadId, status: 'OPEN' },
          orderBy: { createdAt: 'desc' },
        });
      }

      if (!ticket) {
        res.status(404).json({ success: false, message: 'المحادثة غير موجودة أو تم إغلاقها مسبقاً' });
        return;
      }

      const updated = await prisma.supportTicket.update({
        where: { id: ticket.id },
        data: {
          status: 'CLOSED',
          closedAt: new Date(),
          closedBy: 'ADMIN',
        },
      });

      // إشعار المستخدم بأن المحادثة أغلقت
      await prisma.notification.create({
        data: {
          userId: ticket.userId,
          type: 'SYSTEM',
          title: '🔒 تم إغلاق تذكرة الدعم الفني',
          message: 'تم إغلاق المحادثة بنجاح بواسطة فريق خدمة العملاء. يسعدنا دائماً خدمتك وفتح محادثة جديدة في أي وقت.',
          actionLabel: 'تواصل مع الدعم',
        },
      });

      res.json({
        success: true,
        message: 'تم إغلاق المحادثة وأرشفتها بنجاح 🔒',
        ticket: updated,
      });
    } catch (error) {
      console.error('closeSupportThread error:', error);
      res.status(500).json({ success: false, message: 'تعذر إغلاق محادثة الدعم الفني' });
    }
  }

  // ═════════════════════════════════════════════════════════════════
  // 🛡️ رقابة المحادثات والبلاغات (ABUSE REPORTS & CHAT MODERATION)
  // ═════════════════════════════════════════════════════════════════

  /**
   * جلب كافة بلاغات المحادثات بين العملاء
   */
  static async getAbuseReports(req: AuthRequest, res: Response): Promise<void> {
    try {
      const statusFilter = (req.query.status as string) || 'ALL';

      const whereClause: any = {};
      if (statusFilter !== 'ALL') {
        whereClause.status = statusFilter;
      }

      const reports = await prisma.chatReport.findMany({
        where: whereClause,
        include: {
          chat: {
            include: {
              car: {
                include: {
                  user: {
                    select: { id: true, name: true, phone: true, isBlocked: true },
                  },
                  tag: { select: { tagCode: true } },
                },
              },
              messages: {
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
              _count: { select: { messages: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      const formatted = reports.map((r) => ({
        id: r.id,
        chatId: r.chatId,
        reporterType: r.reporterType,
        reason: r.reason,
        details: r.details,
        status: r.status,
        adminNotes: r.adminNotes,
        createdAt: r.createdAt,
        totalMessages: r.chat._count.messages,
        lastMessage: r.chat.messages[0]?.content || 'صورة أو بدون نص',
        carInfo: {
          brand: r.chat.car.brand,
          model: r.chat.car.model,
          plateNumber: r.chat.car.plateNumber,
          tagCode: r.chat.car.tag?.tagCode || 'بدون ملصق',
          colorName: r.chat.car.colorName,
        },
        ownerInfo: {
          id: r.chat.car.user.id,
          name: r.chat.car.user.name,
          phone: r.chat.car.user.phone,
          isBlocked: r.chat.car.user.isBlocked,
        },
      }));

      res.json({ success: true, reports: formatted });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب بلاغات المحادثات' });
    }
  }

  /**
   * جلب سجل المحادثة الكامل والصور لبلاغ معين
   */
  static async getReportMessages(req: AuthRequest, res: Response): Promise<void> {
    try {
      const reportId = req.params.reportId as string;

      const report = await prisma.chatReport.findUnique({
        where: { id: reportId },
        include: {
          chat: {
            include: {
              car: {
                include: {
                  user: true,
                  tag: true,
                },
              },
              messages: {
                orderBy: { createdAt: 'asc' },
              },
            },
          },
        },
      });

      if (!report) {
        res.status(404).json({ success: false, message: 'البلاغ غير موجود' });
        return;
      }

      res.json({
        success: true,
        report: {
          id: report.id,
          reason: report.reason,
          details: report.details,
          reporterType: report.reporterType,
          status: report.status,
          createdAt: report.createdAt,
          adminNotes: report.adminNotes,
          chatStatus: report.chat.status,
        },
        car: report.chat.car,
        owner: {
          id: report.chat.car.user.id,
          name: report.chat.car.user.name,
          phone: report.chat.car.user.phone,
          isBlocked: report.chat.car.user.isBlocked,
        },
        messages: report.chat.messages,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب تفاصيل ورسائل المحادثة' });
    }
  }

  /**
   * اتخاذ إجراء رقابي على المحادثة المبلغ عنها
   */
  static async takeReportAction(req: AuthRequest, res: Response): Promise<void> {
    try {
      const reportId = req.params.reportId as string;
      const { action, notes } = req.body;

      const report = await prisma.chatReport.findUnique({
        where: { id: reportId },
        include: {
          chat: {
            include: { car: true },
          },
        },
      });

      if (!report) {
        res.status(404).json({ success: false, message: 'البلاغ غير موجود' });
        return;
      }

      // تنسيق تاريخ ووقت بدء المحادثة بالعربية
      const chatCreatedAt = report.chat.createdAt;
      const chatDateFormatted = new Date(chatCreatedAt).toLocaleDateString('ar-EG', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      const chatTimeFormatted = new Date(chatCreatedAt).toLocaleTimeString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const chatFullDateStr = `${chatDateFormatted} (${chatTimeFormatted})`;

      const isOwnerComplainant = report.reporterType === 'OWNER';
      let notifTitle = '';
      let notifMessage = '';
      let chatSystemContent = '';
      let responseMessage = '';

      if (action === 'BLOCK_USER') {
        if (!isOwnerComplainant) {
          // البلاغ مقدم من ماسح الـ Tag ضد صاحب السيارة -> حظر صاحب السيارة (المشتكى عليه)
          await prisma.user.update({
            where: { id: report.chat.car.userId },
            data: { isBlocked: true },
          });
          await prisma.chat.update({
            where: { id: report.chatId },
            data: { status: 'BLOCKED' },
          });

          notifTitle = '⚠️ قرار إداري: تم حظر حسابك';
          notifMessage = `تم اتخاذ إجراء رقابي من الإدارة بخصوص الشكوى المقدمة ضدك بشأن المحادثة بتاريخ ${chatFullDateStr}. تقرر حظر حسابك لمخالفة معايير الاستخدام والآداب العامة.`;
          chatSystemContent = `🛡️ قرار الإدارة والرقابة: تم اتخاذ إجراء بخصوص الشكوى المقدمة للمحادثة بتاريخ ${chatFullDateStr}، وتقرر حظر حساب صاحب السيارة وإغلاق المحادثة.`;
          responseMessage = 'تم حظر حساب صاحب السيارة وإغلاق المحادثة بنجاح 🚫';

          await prisma.chatReport.update({
            where: { id: reportId },
            data: { status: 'RESOLVED', adminNotes: notes || 'تم حظر حساب مالك السيارة وإغلاق المحادثة' },
          });
        } else {
          // البلاغ مقدم من صاحب السيارة ضد المُبلّغ (ماسح الـ Tag) -> حظر المُبلّغ المسيء وليس صاحب السيارة!
          await prisma.chat.update({
            where: { id: report.chatId },
            data: { status: 'BLOCKED' },
          });

          // استخراج عنوان IP الخاص بالمُبلّغ وحظره للسيارة وعالمياً
          const reporterIp = webRateLimitService.getIpBySession(report.chat.reporterSessionToken);
          if (reporterIp) {
            webRateLimitService.blockIpForCar(reporterIp, report.chat.carId, 'BLOCKED');
            webRateLimitService.banIpGlobally(reporterIp, 'حظر إداري بسبب سوء استخدام وبلاغ تحرش/إساءة');
          }

          // التأكد من أن صاحب السيارة (مقدم الشكوى) غير محظور إطلاقاً
          await prisma.user.update({
            where: { id: report.chat.car.userId },
            data: { isBlocked: false },
          });

          notifTitle = '🛡️ قرار الإدارة: حظر المُبلّغ المسيء';
          notifMessage = `تم اتخاذ إجراء من قِبل الإدارة بخصوص الشكوى المقدمة بشأن المحادثة بتاريخ ${chatFullDateStr}. تم فحص البلاغ وحظر المُبلّغ المسيء نهائياً وإغلاق المحادثة لحمايتك.`;
          chatSystemContent = `🛡️ قرار الإدارة والرقابة: تم اتخاذ إجراء بخصوص الشكوى المقدمة للمحادثة بتاريخ ${chatFullDateStr}، وتقرر حظر المُبلّغ المسيء نهائياً وإغلاق المحادثة لمخالفة معايير الاستخدام.`;
          responseMessage = 'تم حظر المُبلّغ (ماسح الـ Tag) وإنهاء المحادثة بنجاح 🚫';

          await prisma.chatReport.update({
            where: { id: reportId },
            data: { status: 'RESOLVED', adminNotes: notes || 'تم حظر المُبلّغ (ماسح الـ Tag) عبر الـ IP والجلسة وإغلاق المحادثة' },
          });
        }
      } else if (action === 'TERMINATE_CHAT') {
        await prisma.chat.update({
          where: { id: report.chatId },
          data: { status: 'BLOCKED' },
        });

        notifTitle = '🔒 قرار الإدارة: إغلاق المحادثة';
        notifMessage = `تم اتخاذ إجراء من قِبل الإدارة بخصوص الشكوى المقدمة بشأن المحادثة بتاريخ ${chatFullDateStr}. تم إنهاء وإغلاق المحادثة رسمياً لحسم النزاع.`;
        chatSystemContent = `🔒 قرار الإدارة والرقابة: تم اتخاذ إجراء بخصوص الشكوى المقدمة للمحادثة بتاريخ ${chatFullDateStr}، وقامت الإدارة بإنهاء وإغلاق المحادثة.`;
        responseMessage = 'تم إغلاق المحادثة المسيئة بنجاح 🔒';

        await prisma.chatReport.update({
          where: { id: reportId },
          data: { status: 'RESOLVED', adminNotes: notes || 'تم إنهاء وإغلاق المحادثة' },
        });
      } else if (action === 'DISMISS') {
        notifTitle = '✓ مراجعة إدارية: نتيجة فحص الشكوى';
        notifMessage = `تم اتخاذ إجراء ومراجعة الشكوى المقدمة بخصوص المحادثة بتاريخ ${chatFullDateStr} من قِبل فريق الرقابة، وتم حفظ البلاغ بعد التحقق من عدم وجود مخالفة تستدعي الحظر.`;
        chatSystemContent = `🛡️ قرار الإدارة والرقابة: تم مراجعة وفحص الشكوى المقدمة بخصوص المحادثة بتاريخ ${chatFullDateStr} واكتمال التدقيق الإداري وحفظ البلاغ.`;
        responseMessage = 'تم تجاهل وحفظ البلاغ بعد المراجعة ✓';

        await prisma.chatReport.update({
          where: { id: reportId },
          data: { status: 'DISMISSED', adminNotes: notes || 'تم مراجعة المحادثة ولم يتم رصد مخالفة' },
        });
      } else {
        res.status(400).json({ success: false, message: 'إجراء غير معروف' });
        return;
      }

      // 1. تسجيل رسالة النظام في المحادثة لتوثيق القرار لكلا الطرفين (صاحب الشكوى والمشتكى عليه)
      if (chatSystemContent) {
        await prisma.message.create({
          data: {
            chatId: report.chatId,
            senderType: 'SYSTEM',
            content: chatSystemContent,
          },
        });
      }

      // 2. إرسال إشعار فوري داخل التطبيق لصاحب الشكوى / صاحب السيارة
      if (notifTitle && notifMessage && report.chat?.car?.userId) {
        try {
          await prisma.notification.create({
            data: {
              userId: report.chat.car.userId,
              carId: report.chat.car.id,
              type: 'SECURITY',
              title: notifTitle,
              message: notifMessage,
              actionLabel: 'تفاصيل البلاغ',
            },
          });
        } catch (notifErr) {
          console.error('Failed to create in-app notification for report action:', notifErr);
        }
      }

      // 3. بث التحديث عبر السوكيت المباشر (Socket.io) لغرفة المحادثة ولجهاز صاحب السيارة فوراً
      try {
        const io = getChatIO();
        if (io) {
          if (chatSystemContent) {
            io.to(`chat_${report.chatId}`).emit('new_message', {
              chatId: report.chatId,
              senderType: 'SYSTEM',
              content: chatSystemContent,
              createdAt: new Date(),
            });
          }
          if (report.chat?.car?.userId) {
            io.emit(`owner_alert_${report.chat.car.userId}`, {
              type: 'REPORT_ACTION',
              chatId: report.chatId,
              title: notifTitle,
              message: notifMessage,
            });
          }
        }
      } catch (socketErr) {
        console.error('Failed to broadcast socket event for report action:', socketErr);
      }

      res.json({
        success: true,
        message: `${responseMessage} (تم إرسال إشعار فوري للتطبيق ولأطراف المحادثة)`,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر اتخاذ الإجراء' });
    }
  }

  // ──────────────── إدارة الرسائل السريعة (Quick Canned Messages) ────────────────

  /**
   * جلب كافة الرسائل السريعة للوحة التحكم
   */
  static async listQuickMessages(req: AuthRequest, res: Response): Promise<void> {
    try {
      const messages = await prisma.quickMessage.findMany({
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
      });
      res.json({ success: true, messages, data: messages });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب الرسائل السريعة' });
    }
  }

  /**
   * إنشاء رسالة سريعة جديدة من لوحة التحكم
   */
  static async createQuickMessage(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { title, titleEn, text, textEn, icon, category, isActive, displayOrder } = req.body;
      if (!title || !text) {
        res.status(400).json({ success: false, message: 'عنوان ونص الرسالة مطلوبان' });
        return;
      }

      const message = await prisma.quickMessage.create({
        data: {
          title: title.trim(),
          titleEn: typeof titleEn === 'string' && titleEn.trim() ? titleEn.trim() : null,
          text: text.trim(),
          textEn: typeof textEn === 'string' && textEn.trim() ? textEn.trim() : null,
          icon: icon || 'car',
          category: category || 'GENERAL',
          isActive: isActive !== false,
          displayOrder: typeof displayOrder === 'number' ? displayOrder : 0,
        },
      });

      res.status(201).json({
        success: true,
        message: 'تم إضافة الرسالة السريعة بنجاح ✨',
        quickMessage: message,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر إنشاء الرسالة السريعة' });
    }
  }

  /**
   * تعديل رسالة سريعة
   */
  static async updateQuickMessage(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const { title, titleEn, text, textEn, icon, category, isActive, displayOrder } = req.body;

      const message = await prisma.quickMessage.update({
        where: { id },
        data: {
          ...(title !== undefined && { title: title.trim() }),
          ...(titleEn !== undefined && {
            titleEn: typeof titleEn === 'string' && titleEn.trim() ? titleEn.trim() : null,
          }),
          ...(text !== undefined && { text: text.trim() }),
          ...(textEn !== undefined && {
            textEn: typeof textEn === 'string' && textEn.trim() ? textEn.trim() : null,
          }),
          ...(icon !== undefined && { icon }),
          ...(category !== undefined && { category }),
          ...(isActive !== undefined && { isActive: Boolean(isActive) }),
          ...(displayOrder !== undefined && { displayOrder: Number(displayOrder) }),
        },
      });

      res.json({
        success: true,
        message: 'تم تحديث الرسالة السريعة بنجاح 👍',
        quickMessage: message,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تعديل الرسالة السريعة' });
    }
  }

  /**
   * حذف رسالة سريعة
   */
  static async deleteQuickMessage(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      await prisma.quickMessage.delete({ where: { id } });
      res.json({ success: true, message: 'تم حذف الرسالة السريعة بنجاح 🗑️' });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر حذف الرسالة السريعة' });
    }
  }

  /**
   * تفعيل/تعطيل رسالة سريعة بضغطة زر
   */
  static async toggleQuickMessage(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const current = await prisma.quickMessage.findUnique({ where: { id } });
      if (!current) {
        res.status(404).json({ success: false, message: 'الرسالة غير موجودة' });
        return;
      }

      const updated = await prisma.quickMessage.update({
        where: { id },
        data: { isActive: !current.isActive },
      });

      res.json({
        success: true,
        message: updated.isActive ? 'تم تفعيل الرسالة السريعة بنجاح' : 'تم تعطيل الرسالة السريعة بنجاح',
        isActive: updated.isActive,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تغيير حالة الرسالة السريعة' });
    }
  }
  /**
   * جلب جميع المنتجات في المتجر للوحة التحكم
   */
  static async listProducts(req: AuthRequest, res: Response): Promise<void> {
    try {
      const products = await prisma.product.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      });
      res.json({ success: true, products });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب قائمة المنتجات' });
    }
  }

  /**
   * إضافة منتج جديد في المتجر
   */
  static async createProduct(req: AuthRequest, res: Response): Promise<void> {
    try {
      const {
        name,
        subtitle,
        price,
        originalPrice,
        discountPercent,
        imageAsset,
        badgeText,
        description,
        features,
        inStock,
        sortOrder,
      } = req.body;

      if (!name || !price) {
        res.status(400).json({ success: false, message: 'اسم المنتج والسعر مطلوبان' });
        return;
      }

      const baseSlug = (name as string)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
        .replace(/^-|-$/g, '') || 'product';
      const uniqueSlug = `${baseSlug}-${Date.now().toString(36)}`;

      let featuresJson = null;
      if (typeof features === 'string') {
        featuresJson = features;
      } else if (Array.isArray(features)) {
        featuresJson = JSON.stringify(features);
      }

      const product = await prisma.product.create({
        data: {
          name: (name as string).trim(),
          slug: uniqueSlug,
          subtitle: (subtitle as string || '').trim(),
          price: parseFloat(price) || 0,
          originalPrice: originalPrice ? parseFloat(originalPrice) : null,
          discountPercent: discountPercent ? parseInt(discountPercent, 10) : null,
          imageAsset: (imageAsset as string || 'assets/images/store/tag_trunk.jpg').trim(),
          badgeText: badgeText ? (badgeText as string).trim() : null,
          description: description ? (description as string).trim() : null,
          features: featuresJson,
          inStock: inStock !== undefined ? Boolean(inStock) : true,
          sortOrder: sortOrder ? parseInt(sortOrder, 10) : 0,
        },
      });

      res.status(201).json({ success: true, message: 'تمت إضافة المنتج بنجاح 🛍️', product });
    } catch (error) {
      console.error('Error creating product:', error);
      res.status(500).json({ success: false, message: 'تعذر إضافة المنتج' });
    }
  }

  /**
   * تعديل بيانات المنتج والأسعار والخصومات والصورة
   */
  static async updateProduct(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const {
        name,
        subtitle,
        price,
        originalPrice,
        discountPercent,
        imageAsset,
        badgeText,
        description,
        features,
        inStock,
        sortOrder,
      } = req.body;

      const existing = await prisma.product.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, message: 'المنتج غير موجود' });
        return;
      }

      let featuresJson = existing.features;
      if (typeof features === 'string') {
        featuresJson = features;
      } else if (Array.isArray(features)) {
        featuresJson = JSON.stringify(features);
      }

      const updated = await prisma.product.update({
        where: { id },
        data: {
          name: name !== undefined ? (name as string).trim() : existing.name,
          subtitle: subtitle !== undefined ? (subtitle as string).trim() : existing.subtitle,
          price: price !== undefined ? parseFloat(price) : existing.price,
          originalPrice: originalPrice !== undefined ? (originalPrice ? parseFloat(originalPrice) : null) : existing.originalPrice,
          discountPercent: discountPercent !== undefined ? (discountPercent ? parseInt(discountPercent, 10) : null) : existing.discountPercent,
          imageAsset: imageAsset !== undefined ? (imageAsset as string).trim() : existing.imageAsset,
          badgeText: badgeText !== undefined ? (badgeText ? (badgeText as string).trim() : null) : existing.badgeText,
          description: description !== undefined ? (description ? (description as string).trim() : null) : existing.description,
          features: featuresJson,
          inStock: inStock !== undefined ? Boolean(inStock) : existing.inStock,
          sortOrder: sortOrder !== undefined ? parseInt(sortOrder, 10) : existing.sortOrder,
        },
      });

      res.json({ success: true, message: 'تم تحديث بيانات المنتج بنجاح ✨', product: updated });
    } catch (error) {
      console.error('Error updating product:', error);
      res.status(500).json({ success: false, message: 'تعذر تعديل المنتج' });
    }
  }

  /**
   * تغيير حالة توفر المنتج (متوفر / غير متوفر)
   */
  static async toggleProductStock(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const current = await prisma.product.findUnique({ where: { id } });
      if (!current) {
        res.status(404).json({ success: false, message: 'المنتج غير موجود' });
        return;
      }

      const updated = await prisma.product.update({
        where: { id },
        data: { inStock: !current.inStock },
      });

      res.json({
        success: true,
        message: updated.inStock ? 'تم تعيين المنتج كـ (متوفر حالياً) في المتجر ✅' : 'تم تعيين المنتج كـ (غير متوفر) في المتجر ⛔',
        inStock: updated.inStock,
        product: updated,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تغيير حالة توفر المنتج' });
    }
  }

  /**
   * إزالة/حذف منتج من المتجر
   */
  static async deleteProduct(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const current = await prisma.product.findUnique({ where: { id } });
      if (!current) {
        res.status(404).json({ success: false, message: 'المنتج غير موجود' });
        return;
      }

      await prisma.orderItem.updateMany({
        where: { productId: id },
        data: { productId: null },
      });

      await prisma.product.delete({ where: { id } });

      res.json({ success: true, message: 'تم حذف المنتج من المتجر بنجاح 🗑️' });
    } catch (error) {
      console.error('Error deleting product:', error);
      res.status(500).json({ success: false, message: 'تعذر حذف المنتج' });
    }
  }

  /**
   * رفع صورة منتج للمتجر
   */
  static async uploadProductImage(req: Request, res: Response): Promise<void> {
    try {
      const file = (req as any).file;
      if (!file) {
        res.status(400).json({ success: false, message: 'لم يتم إرسال أي ملف صورة' });
        return;
      }
      const fileUrl = `/uploads/${file.filename}`;
      res.json({
        success: true,
        message: 'تم رفع صورة المنتج بنجاح 🖼️',
        url: fileUrl,
        filename: file.filename,
      });
    } catch (error) {
      console.error('Error uploading product image:', error);
      res.status(500).json({ success: false, message: 'فشل رفع الصورة' });
    }
  }

  /**
   * جلب جميع شرائح السلايدر للمشرف
   */
  static async listBanners(req: AuthRequest, res: Response): Promise<void> {
    try {
      const banners = await prisma.storeBanner.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      });
      res.json({ success: true, banners });
    } catch (error) {
      console.error('Error listing store banners:', error);
      res.status(500).json({ success: false, message: 'تعذر جلب شرائح السلايدر' });
    }
  }

  /**
   * إضافة شريحة جديدة للسلايدر
   */
  static async createBanner(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { image, title, location, subtitle, badge, sortOrder, isActive } = req.body;
      if (!image) {
        res.status(400).json({ success: false, message: 'الصورة مطلوبة لإضافة الشريحة' });
        return;
      }
      const banner = await prisma.storeBanner.create({
        data: {
          image: (image as string).trim(),
          title: title ? (title as string).trim() : null,
          location: location ? (location as string).trim() : null,
          subtitle: subtitle ? (subtitle as string).trim() : null,
          badge: badge ? (badge as string).trim() : null,
          sortOrder: sortOrder ? parseInt(sortOrder, 10) : 0,
          isActive: isActive !== undefined ? Boolean(isActive) : true,
        },
      });
      res.status(201).json({ success: true, message: 'تمت إضافة شريحة السلايدر بنجاح 🖼️✨', banner });
    } catch (error) {
      console.error('Error creating banner:', error);
      res.status(500).json({ success: false, message: 'تعذر إضافة شريحة السلايدر' });
    }
  }

  /**
   * تعديل شريحة سلايدر
   */
  static async updateBanner(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const { image, title, location, subtitle, badge, sortOrder, isActive } = req.body;
      const existing = await prisma.storeBanner.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, message: 'شريحة السلايدر غير موجودة' });
        return;
      }
      const updated = await prisma.storeBanner.update({
        where: { id },
        data: {
          image: image !== undefined ? (image as string).trim() : existing.image,
          title: title !== undefined ? (title ? (title as string).trim() : null) : existing.title,
          location: location !== undefined ? (location ? (location as string).trim() : null) : existing.location,
          subtitle: subtitle !== undefined ? (subtitle ? (subtitle as string).trim() : null) : existing.subtitle,
          badge: badge !== undefined ? (badge ? (badge as string).trim() : null) : existing.badge,
          sortOrder: sortOrder !== undefined ? parseInt(sortOrder, 10) : existing.sortOrder,
          isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
        },
      });
      res.json({ success: true, message: 'تم تحديث شريحة السلايدر بنجاح ✨', banner: updated });
    } catch (error) {
      console.error('Error updating banner:', error);
      res.status(500).json({ success: false, message: 'تعذر تعديل شريحة السلايدر' });
    }
  }

  /**
   * تفعيل / تعطيل شريحة سلايدر
   */
  static async toggleBanner(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const existing = await prisma.storeBanner.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, message: 'شريحة السلايدر غير موجودة' });
        return;
      }
      const updated = await prisma.storeBanner.update({
        where: { id },
        data: { isActive: !existing.isActive },
      });
      res.json({
        success: true,
        message: updated.isActive ? 'تم تفعيل ظهور الشريحة في السلايدر ✅' : 'تم إخفاء الشريحة من السلايدر ⏸️',
        isActive: updated.isActive,
        banner: updated,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تغيير حالة الشريحة' });
    }
  }

  /**
   * حذف / إزالة شريحة من السلايدر
   */
  static async deleteBanner(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const existing = await prisma.storeBanner.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, message: 'شريحة السلايدر غير موجودة' });
        return;
      }
      await prisma.storeBanner.delete({ where: { id } });
      res.json({ success: true, message: 'تم إزالة الشريحة من السلايدر بنجاح 🗑️' });
    } catch (error) {
      console.error('Error deleting banner:', error);
      res.status(500).json({ success: false, message: 'تعذر حذف شريحة السلايدر' });
    }
  }

  /**
   * جلب سجلات الأخطاء المسجلة في السيرفر (Error Tracking)
   */
  static async getErrorLogs(req: AuthRequest, res: Response): Promise<void> {
    try {
      const page = Math.max(1, parseInt(req.query.page as string || '1', 10));
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string || '50', 10)));
      const skip = (page - 1) * limit;

      const [logs, total] = await Promise.all([
        prisma.errorLog.findMany({
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit,
        }),
        prisma.errorLog.count(),
      ]);

      const unresolvedCount = await prisma.errorLog.count({
        where: { isResolved: false },
      });

      res.json({
        success: true,
        data: logs,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          unresolvedCount,
        },
      });
    } catch (error) {
      console.error('Error fetching error logs:', error);
      res.status(500).json({ success: false, message: 'تعذر جلب سجلات الأخطاء' });
    }
  }

  /**
   * تعليم الخطأ كمحلول / غير محلول
   */
  static async toggleResolveErrorLog(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const existing = await prisma.errorLog.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, message: 'سجل الخطأ غير موجود' });
        return;
      }

      const updated = await prisma.errorLog.update({
        where: { id },
        data: { isResolved: !existing.isResolved },
      });

      res.json({
        success: true,
        message: updated.isResolved ? 'تم تعليم الخطأ كمحلول ✅' : 'تمت إعادة فتح الخطأ',
        log: updated,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تحديث حالة الخطأ' });
    }
  }

  /**
   * حذف سجل خطأ محدد
   */
  static async deleteErrorLog(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      await prisma.errorLog.delete({ where: { id } });
      res.json({ success: true, message: 'تم حذف سجل الخطأ بنجاح 🗑️' });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر حذف سجل الخطأ' });
    }
  }

  /**
   * مسح جميع سجلات الأخطاء
   */
  static async clearAllErrorLogs(_req: AuthRequest, res: Response): Promise<void> {
    try {
      await prisma.errorLog.deleteMany({});
      res.json({ success: true, message: 'تم مسح كافة سجلات الأخطاء بنجاح 🧹' });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر مسح سجلات الأخطاء' });
    }
  }

  /**
   * إرسال إشعار عام (Broadcast Push Notification) لكافة مستخدمي التطبيق
   */
  static async broadcastNotification(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { title, message } = req.body;
      if (!title || !title.trim() || !message || !message.trim()) {
        res.status(400).json({ success: false, message: 'عنوان الإشعار ونص الرسالة مطلوبان' });
        return;
      }

      // فحص الـ Cooldown لحماية السيرفر من الـ Overload والتكرار
      const now = Date.now();
      if (now - lastBroadcastTimestamp < BROADCAST_COOLDOWN_MS) {
        const remainingSeconds = Math.ceil((BROADCAST_COOLDOWN_MS - (now - lastBroadcastTimestamp)) / 1000);
        res.status(429).json({
          success: false,
          message: `يرجى الانتظار ${remainingSeconds} ثانية قبل إرسال إشعار عام جديد لحماية السيرفر من الضغط الزائد ⏳`,
        });
        return;
      }

      const cleanTitle = title.trim();
      const cleanMessage = message.trim();

      // جلب جميع المستخدمين النشطين
      const users = await prisma.user.findMany({
        where: { isBlocked: false },
        select: { id: true, fcmToken: true, notificationsEnabled: true },
      });

      if (!users.length) {
        res.json({ success: true, message: 'لا يوجد مستخدمون حالياً لإرسال الإشعار إليهم', count: 0 });
        return;
      }

      // 1. إضافة الإشعار في قاعدة البيانات لكل مستخدم
      const createNotifPromises = users.map((u) =>
        prisma.notification.create({
          data: {
            userId: u.id,
            type: 'SYSTEM',
            title: cleanTitle,
            message: cleanMessage,
            actionLabel: 'تنبيه عام',
          },
        }).catch((err) => console.error('Failed to create in-app notification for user:', u.id, err))
      );

      await Promise.all(createNotifPromises);

      // 2. تجميع الـ Tokens الفريدة فقط لمنع تكرار الإشعار للمستخدمين (Deduplicated Unique Set)
      const uniqueTokens = Array.from(
        new Set(
          users
            .filter((u) => u.fcmToken && u.notificationsEnabled)
            .map((u) => u.fcmToken!.trim())
        )
      );

      // تسجيل وقت آخر إرسال لتفعيل الـ Cooldown
      lastBroadcastTimestamp = Date.now();

      // 3. إرسال Push Notification بالترتيب على دفعات مع تأخير زمني خفيف لحماية السيرفر من الـ Overload
      PushNotificationService.sendPushInBatches(
        uniqueTokens,
        {
          title: cleanTitle,
          body: cleanMessage,
          data: { type: 'BROADCAST_ANNOUNCEMENT' },
          tag: 'rakna_broadcast',
          collapseKey: 'broadcast_announcement',
        },
        { batchSize: 20, delayMs: 250 }
      ).catch((err) => console.error('Error in broadcast sendPushInBatches:', err));

      res.json({
        success: true,
        message: `تم بدء إرسال الإشعار بنجاح إلى ${uniqueTokens.length} جهاز بترتيب منظم 📢`,
        recipientsCount: users.length,
        devicesCount: uniqueTokens.length,
      });
    } catch (error: any) {
      console.error('Error in broadcastNotification:', error);
      res.status(500).json({ success: false, message: 'تعذر إرسال الإشعار العام' });
    }
  }

  private static async ensureAppConfigAndFeatures() {
    const config = await prisma.appConfig.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });

    const defaultFeatures = [
      {
        key: 'store_enabled',
        titleAr: 'متجر ركنة (Store)',
        titleEn: 'Rakna Store',
        description: 'إظهار أو إخفاء تبويب المتجر وشراء الملصقات داخل التطبيق.',
        category: 'STORE',
        isEnabled: true,
        isSystem: true,
        sortOrder: 1,
      },
      {
        key: 'qr_scanner_enabled',
        titleAr: 'ماسح الـ QR السريع',
        titleEn: 'QR Scanner Button',
        description: 'تفعيل زر المسح الضوئي المركزي في شريط التنقل السفلي.',
        category: 'CORE',
        isEnabled: true,
        isSystem: true,
        sortOrder: 2,
      },
      {
        key: 'nfc_scan_enabled',
        titleAr: 'قراءة شرائح NFC',
        titleEn: 'NFC Tag Reading',
        description: 'تفعيل استشعار وقراءة ملصقات NFC داخل التطبيق.',
        category: 'CORE',
        isEnabled: true,
        isSystem: true,
        sortOrder: 3,
      },
      {
        key: 'reporter_photos_enabled',
        titleAr: 'صور الكاميرا في البلاغات',
        titleEn: 'Reporter Camera Photos',
        description: 'السماح للمُبلّغين بالتقاط وإرسال صور فورية عند الإبلاغ.',
        category: 'COMMUNICATION',
        isEnabled: true,
        isSystem: true,
        sortOrder: 4,
      },
      {
        key: 'car_maintenance_enabled',
        titleAr: 'دفتر صيانة السيارة',
        titleEn: 'Car Maintenance Tracker',
        description: 'تفعيل متابعة الصيانة الدورية وتذكيراتها داخل شاشة مركباتي.',
        category: 'CORE',
        isEnabled: false,
        isSystem: true,
        sortOrder: 5,
      },
      {
        key: 'live_support_enabled',
        titleAr: 'خدمة العملاء والدعم المباشر',
        titleEn: 'Help & Live Support',
        description: 'إتاحة قسم المساعدة والتواصل مع الدعم الفني من صفحة الحساب.',
        category: 'COMMUNICATION',
        isEnabled: true,
        isSystem: true,
        sortOrder: 6,
      },
      {
        key: 'dark_mode_enabled',
        titleAr: 'الوضع الليلي (Dark Mode)',
        titleEn: 'Dark Mode Toggle',
        description: 'إتاحة خيار التبديل إلى الوضع الداكن في إعدادات الحساب.',
        category: 'GENERAL',
        isEnabled: true,
        isSystem: true,
        sortOrder: 7,
      },
      {
        key: 'english_language_enabled',
        titleAr: 'تبديل اللغة (عربي / English)',
        titleEn: 'English Language Switch',
        description: 'إتاحة زر تغيير لغة التطبيق بين العربية والإنجليزية.',
        category: 'GENERAL',
        isEnabled: true,
        isSystem: true,
        sortOrder: 8,
      },
    ];

    for (const f of defaultFeatures) {
      await prisma.appFeatureFlag.upsert({
        where: { key: f.key },
        create: f,
        update: {},
      });
    }

    const features = await prisma.appFeatureFlag.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });

    return { config, features };
  }

  /**
   * نقطة نهاية عامة لتطبيق الموبايل لجلب إعدادات التحديث وخصائص التطبيق
   */
  static async getPublicAppConfig(_req: Request, res: Response): Promise<void> {
    try {
      const { config, features } = await AdminController.ensureAppConfigAndFeatures();
      const featuresMap: Record<string, boolean> = {};
      for (const f of features) {
        featuresMap[f.key] = Boolean(f.isEnabled);
      }

      res.json({
        success: true,
        config,
        features: featuresMap,
        featuresList: features,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب إعدادات التطبيق' });
    }
  }

  /**
   * استعراض إعدادات التحديث والخصائص في لوحة التحكم
   */
  static async getAdminAppConfig(_req: AuthRequest, res: Response): Promise<void> {
    try {
      const { config, features } = await AdminController.ensureAppConfigAndFeatures();
      res.json({ success: true, config, features });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر جلب إعدادات التحديث والخصائص' });
    }
  }

  /**
   * تحديث إعدادات إصدار التطبيق ووضع الصيانة
   */
  static async updateAdminAppConfig(req: AuthRequest, res: Response): Promise<void> {
    try {
      const {
        latestVersion,
        minSupportedVersion,
        forceUpdate,
        isUpdateActive,
        updateTitle,
        updateNotes,
        androidStoreUrl,
        iosStoreUrl,
        maintenanceMode,
        maintenanceMessage,
      } = req.body || {};

      const data: any = {};
      if (typeof latestVersion === 'string' && latestVersion.trim()) data.latestVersion = latestVersion.trim();
      if (typeof minSupportedVersion === 'string' && minSupportedVersion.trim()) data.minSupportedVersion = minSupportedVersion.trim();
      if (forceUpdate !== undefined) data.forceUpdate = Boolean(forceUpdate);
      if (isUpdateActive !== undefined) data.isUpdateActive = Boolean(isUpdateActive);
      if (typeof updateTitle === 'string') data.updateTitle = updateTitle.trim();
      if (typeof updateNotes === 'string') data.updateNotes = updateNotes.trim();
      if (typeof androidStoreUrl === 'string') data.androidStoreUrl = androidStoreUrl.trim();
      if (typeof iosStoreUrl === 'string') data.iosStoreUrl = iosStoreUrl.trim();
      if (maintenanceMode !== undefined) data.maintenanceMode = Boolean(maintenanceMode);
      if (typeof maintenanceMessage === 'string') data.maintenanceMessage = maintenanceMessage.trim();

      const config = await prisma.appConfig.upsert({
        where: { id: 'default' },
        create: { id: 'default', ...data },
        update: data,
      });

      res.json({
        success: true,
        message: 'تم حفظ إعدادات التحديث والصيانة بنجاح ✅',
        config,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر حفظ إعدادات التحديث' });
    }
  }

  /**
   * إضافة خاصية (Feature Flag) جديدة للتطبيق
   */
  static async createFeatureFlag(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { key, titleAr, titleEn, description, category, isEnabled } = req.body || {};
      const cleanKey = (key || '').toString().trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      if (!cleanKey || !titleAr) {
        res.status(400).json({ success: false, message: 'مفتاح الخاصية والاسم العربي مطلوبان' });
        return;
      }

      const existing = await prisma.appFeatureFlag.findUnique({ where: { key: cleanKey } });
      if (existing) {
        res.status(400).json({ success: false, message: 'مفتاح الخاصية مستخدم مسبقاً' });
        return;
      }

      const count = await prisma.appFeatureFlag.count();
      const feature = await prisma.appFeatureFlag.create({
        data: {
          key: cleanKey,
          titleAr: titleAr.toString().trim(),
          titleEn: (titleEn || titleAr).toString().trim(),
          description: (description || '').toString().trim(),
          category: (category || 'GENERAL').toString().trim().toUpperCase(),
          isEnabled: isEnabled !== false,
          isSystem: false,
          sortOrder: count + 1,
        },
      });

      res.status(201).json({
        success: true,
        message: `تمت إضافة الخاصية (${feature.titleAr}) بنجاح`,
        feature,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر إضافة الخاصية الجديدة' });
    }
  }

  /**
   * تعديل بيانات خاصية
   */
  static async updateFeatureFlag(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const { titleAr, titleEn, description, category, isEnabled } = req.body || {};
      const data: any = {};
      if (typeof titleAr === 'string' && titleAr.trim()) data.titleAr = titleAr.trim();
      if (typeof titleEn === 'string' && titleEn.trim()) data.titleEn = titleEn.trim();
      if (typeof description === 'string') data.description = description.trim();
      if (typeof category === 'string' && category.trim()) data.category = category.trim().toUpperCase();
      if (isEnabled !== undefined) data.isEnabled = Boolean(isEnabled);

      const feature = await prisma.appFeatureFlag.update({
        where: { id },
        data,
      });

      res.json({ success: true, feature });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تحديث الخاصية' });
    }
  }

  /**
   * تبديل تفعيل/تعطيل خاصية بضغطة واحدة
   */
  static async toggleFeatureFlag(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const existing = await prisma.appFeatureFlag.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, message: 'الخاصية غير موجودة' });
        return;
      }

      const feature = await prisma.appFeatureFlag.update({
        where: { id },
        data: { isEnabled: !existing.isEnabled },
      });

      res.json({
        success: true,
        message: feature.isEnabled
          ? `تم تفعيل "${feature.titleAr}" بنجاح ✅`
          : `تم تعطيل "${feature.titleAr}"`,
        feature,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر تغيير حالة الخاصية' });
    }
  }

  /**
   * حذف خاصية مخصصة
   */
  static async deleteFeatureFlag(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const existing = await prisma.appFeatureFlag.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, message: 'الخاصية غير موجودة' });
        return;
      }
      if (existing.isSystem) {
        res.status(400).json({ success: false, message: 'لا يمكن حذف خاصية أساسية — يمكنك تعطيلها فقط' });
        return;
      }

      await prisma.appFeatureFlag.delete({ where: { id } });
      res.json({ success: true, message: 'تم حذف الخاصية بنجاح' });
    } catch (error) {
      res.status(500).json({ success: false, message: 'تعذر حذف الخاصية' });
    }
  }

  /**
   * تحميل نسخة احتياطية كاملة من قاعدة البيانات (SQLite .db أو JSON)
   */
  static async downloadDatabaseBackup(req: AuthRequest, res: Response): Promise<void> {
    try {
      const format = req.query.format === 'json' ? 'json' : 'db';
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

      if (format === 'json') {
        const [
          users,
          cars,
          tags,
          tagBatches,
          activationCodes,
          chats,
          messages,
          products,
          orders,
          orderItems,
          notifications,
          tagScanLogs,
          chatReports,
          supportTickets,
          supportMessages,
          quickMessages,
          storeBanners,
          governorates,
          errorLogs,
          appConfigs,
          appFeatureFlags,
        ] = await Promise.all([
          prisma.user.findMany(),
          prisma.car.findMany(),
          prisma.tag.findMany(),
          prisma.tagBatch.findMany(),
          prisma.activationCode.findMany(),
          prisma.chat.findMany(),
          prisma.message.findMany(),
          prisma.product.findMany(),
          prisma.order.findMany(),
          prisma.orderItem.findMany(),
          prisma.notification.findMany(),
          prisma.tagScanLog.findMany(),
          prisma.chatReport.findMany(),
          prisma.supportTicket.findMany(),
          prisma.supportMessage.findMany(),
          prisma.quickMessage.findMany(),
          prisma.storeBanner.findMany(),
          prisma.governorate.findMany(),
          prisma.errorLog.findMany(),
          prisma.appConfig.findMany(),
          prisma.appFeatureFlag.findMany(),
        ]);

        const payload = {
          exportedAt: new Date().toISOString(),
          version: '1.0',
          tables: {
            users,
            cars,
            tags,
            tagBatches,
            activationCodes,
            chats,
            messages,
            products,
            orders,
            orderItems,
            notifications,
            tagScanLogs,
            chatReports,
            supportTickets,
            supportMessages,
            quickMessages,
            storeBanners,
            governorates,
            errorLogs,
            appConfigs,
            appFeatureFlags,
          },
        };

        const jsonContent = JSON.stringify(payload, null, 2);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="rakna-backup-${stamp}.json"`);
        res.send(jsonContent);
        return;
      }

      const tmpPath = path.join(os.tmpdir(), `rakna-backup-${stamp}-${uuidv4().slice(0, 6)}.db`);

      try {
        await prisma.$executeRawUnsafe(`VACUUM INTO '${tmpPath.replace(/'/g, "''")}'`);
      } catch (vacuumErr) {
        try {
          await prisma.$executeRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE)');
        } catch {}

        const dbUrl = process.env.DATABASE_URL || 'file:../data/rakna.db';
        const raw = dbUrl.startsWith('file:') ? dbUrl.slice(5) : dbUrl;
        const candidates = [
          path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), 'prisma', raw),
          path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw),
          path.join(process.env.DATA_DIR || path.join(process.cwd(), 'data'), 'rakna.db'),
        ];
        const found = candidates.find((p) => fs.existsSync(p));
        if (!found) {
          console.error('[Backup] VACUUM failed and source DB not found:', vacuumErr);
          res.status(500).json({ success: false, message: 'تعذر إنشاء نسخة قاعدة البيانات على الخادم' });
          return;
        }
        fs.copyFileSync(found, tmpPath);
      }

      res.download(tmpPath, `rakna-backup-${stamp}.db`, (err) => {
        fs.unlink(tmpPath, () => {});
        if (err && !res.headersSent) {
          res.status(500).json({ success: false, message: 'تعذر إرسال ملف النسخة الاحتياطية' });
        }
      });
    } catch (error) {
      console.error('[AdminController.downloadDatabaseBackup]', error);
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: 'حدث خطأ أثناء تجهيز النسخة الاحتياطية' });
      }
    }
  }
}

