import express, { Request, Response } from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import multer from 'multer';

dotenv.config();

const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  try { fs.mkdirSync(dataDir, { recursive: true }); } catch (_) {}
}

const uploadsDir = path.join(dataDir, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (_) {}
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    const cleanBase = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
    const uniqueName = `product_${cleanBase}_${Date.now()}${ext}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
});

import { prisma } from './config/prisma';
import { errorHandler } from './middlewares/error.middleware';
import { authenticateOwner, authenticateAdmin, optionalOwner } from './middlewares/auth.middleware';
import { AuthController } from './controllers/auth.controller';
import { CarsController } from './controllers/cars.controller';
import { TagsController } from './controllers/tags.controller';
import { ReporterController } from './controllers/reporter.controller';
import { syncTagsQrCodesToProduction } from './controllers/admin.controller';
import { ChatsController } from './controllers/chats.controller';
import { StoreController } from './controllers/store.controller';
import { NotificationsController } from './controllers/notifications.controller';
import { ChatExpiryService } from './services/chatExpiry.service';
import { AdminController } from './controllers/admin.controller';
import { SupportController } from './controllers/support.controller';
import { WebChatController } from './controllers/webChat.controller';
import { setupChatGateway } from './sockets/chat.gateway';

const app = express();
const server = http.createServer(app);

const PORT = parseInt(process.env.PORT || '5000', 10);
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

// Trust reverse proxies (Cloudflare, Nginx, Render, Railway, etc.)
app.set('trust proxy', true);

// 1. Security & Core Middlewares
app.use(
  helmet({
    crossOriginResourcePolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: ["'self'", "https:", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https:", "blob:"],
        fontSrc: ["'self'", "https:", "data:"],
        connectSrc: ["'self'", "http:", "https:", "ws:", "wss:"],
      },
    },
  })
);
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) return callback(null, true);
    // In development or local testing, allow any localhost or 127.0.0.1 on any port (Flutter Web, Vite, etc.)
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }
    const allowed = (process.env.CORS_ORIGIN || '*').split(',').map(s => s.trim());
    if (allowed.includes('*') || allowed.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, true);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
}));
app.options('*', cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Static uploads directories (persistent data/uploads first, bundled uploads fallback)
app.use('/uploads', express.static(uploadsDir));
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

// Static landing and public assets
app.use(express.static(path.join(process.cwd(), 'public')));

// Root Route: Serve Landing Page for rakna.tech / API Info for api.rakna.tech
app.get('/', (req: Request, res: Response) => {
  const host = (req.hostname || '').toLowerCase();
  if (host.startsWith('api.')) {
    return res.json({
      status: 'online',
      app: 'Rakna API Server',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
    });
  }
  const landingPath = path.join(process.cwd(), 'public/landing/index.html');
  if (fs.existsSync(landingPath)) {
    return res.sendFile(landingPath);
  }
  return res.json({
    status: 'online',
    app: 'Rakna API Server',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Android App Links & iOS Universal Links Verification
app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
  const filePath = path.join(process.cwd(), 'public/.well-known/assetlinks.json');
  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'application/json');
    return res.sendFile(filePath);
  }
  return res.status(404).json({ error: 'Assetlinks not found' });
});

app.get('/.well-known/apple-app-site-association', (_req: Request, res: Response) => {
  const filePath = path.join(process.cwd(), 'public/.well-known/apple-app-site-association');
  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'application/json');
    return res.sendFile(filePath);
  }
  return res.status(404).json({ error: 'Apple app site association not found' });
});

// Public Stranger Web Chat & Deep-link Page for QR/NFC Scans
app.get('/t/:tagCode', WebChatController.renderTagPage);

// Public Privacy Policy & Terms of Service (Required for Apple App Store & Google Play)
app.get('/privacy', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>سياسة الخصوصية - ركنة Rakna</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 820px; margin: 0 auto; padding: 28px 20px; line-height: 1.75; color: #111827; background: #f9fafb; }
    .card { background: #fff; border-radius: 14px; padding: 28px; box-shadow: 0 2px 12px rgba(0,0,0,0.06); }
    h1 { margin-top: 0; color: #111827; }
    h2 { margin-top: 24px; color: #1f2937; font-size: 1.15rem; }
    hr { border: none; border-top: 1px solid #e5e7eb; margin: 28px 0; }
  </style>
</head>
<body>
  <div class="card">
    <h1>سياسة الخصوصية — تطبيق ركنة (Rakna)</h1>
    <p>يلتزم تطبيق <strong>ركنة (Rakna)</strong> بحماية خصوصية بيانات مالكي المركبات والمُبلّغين بالكامل.</p>
    <h2>1. البيانات التي نجمعها</h2>
    <ul>
      <li>رقم الهاتف والاسم لإنشاء حساب مالك المركبة والتحقق منه.</li>
      <li>بيانات المركبة غير الحساسة (الماركة، الموديل، اللون) وربطها بملصق QR/NFC.</li>
      <li>رسائل التنبيه والصور الملتقطة عبر الكاميرا داخل التطبيق (تُعرض لمرة واحدة ولا تُحفظ على جهاز المالك).</li>
      <li>رمز الإشعارات (FCM Token) لإرسال تنبيهات المركبة الفورية.</li>
    </ul>
    <h2>2. حماية الخصوصية وعدم مشاركة البيانات</h2>
    <p>لا يتم عرض رقم هاتفك أو اسمك الحقيقي أو موقعك لأي مُبلّغ يقوم بمسح الملصق. ولا نبيع أو نشارك بيانات المستخدمين مع أي طرف ثالث.</p>
    <h2>3. الصلاحيات المطلوبة</h2>
    <ul>
      <li><strong>الكاميرا:</strong> لمسح رموز QR والتقاط صورة تنبيه فورية.</li>
      <li><strong>قارئ NFC:</strong> لقراءة ملصقات ركنة الذكية.</li>
      <li><strong>الإشعارات:</strong> لاستلام بلاغات المركبة الفورية.</li>
    </ul>
    <h2>4. حذف الحساب والبيانات</h2>
    <p>يمكنك حذف حسابك وجميع بياناتك المرتبطة نهائياً في أي وقت من داخل التطبيق عبر: <strong>الحساب &larr; حذف الحساب نهائياً</strong>.</p>
    <h2>5. التواصل</h2>
    <p>للاستفسارات أو طلبات الخصوصية: <strong>raknaofficial@gmail.com</strong></p>
    <hr />
    <div dir="ltr" lang="en">
      <h1>Privacy Policy — Rakna</h1>
      <p><strong>Rakna</strong> is committed to protecting the privacy of vehicle owners and reporters.</p>
      <h2>1. Information We Collect</h2>
      <p>Phone number and display name for account verification, vehicle brand/model/color, anonymous alert messages/one-time camera photos, and push notification tokens (FCM).</p>
      <h2>2. Zero-Knowledge Protection</h2>
      <p>Your phone number, real name, and location are never exposed to reporters scanning your QR/NFC tag. We do not sell user data to third parties.</p>
      <h2>3. Account Deletion</h2>
      <p>You can permanently delete your account and associated data anytime in-app via <strong>Account &rarr; Delete Account</strong>.</p>
      <h2>4. Contact</h2>
      <p>For privacy inquiries, contact: <strong>raknaofficial@gmail.com</strong></p>
    </div>
  </div>
</body>
</html>`);
});

app.get('/terms', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>شروط الاستخدام - ركنة Rakna</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 820px; margin: 0 auto; padding: 28px 20px; line-height: 1.75; color: #111827; background: #f9fafb; }
    .card { background: #fff; border-radius: 14px; padding: 28px; box-shadow: 0 2px 12px rgba(0,0,0,0.06); }
  </style>
</head>
<body>
  <div class="card">
    <h1>شروط الاستخدام — تطبيق ركنة (Rakna)</h1>
    <p>باستخدامك لتطبيق ركنة، فإنك توافق على استخدام خدمة التواصل الذكي لأغراض الإبلاغ المشروع عن المركبات فقط، مع الالتزام التام بعدم إرسال أي محتوى مسيء أو مضايقات.</p>
    <p>يمنع منعاً باتاً إساءة استخدام المحادثات أو الكاميرا، ويحق للإدارة حظر أي حساب أو جلسة تخالف هذه الشروط فوراً.</p>
    <hr />
    <div dir="ltr" lang="en">
      <h1>Terms of Use — Rakna</h1>
      <p>By using Rakna, you agree to use anonymous vehicle alerts strictly for legitimate communication. There is zero tolerance for abusive content or harassment; violators may be blocked and reported.</p>
    </div>
  </div>
</body>
</html>`);
});

// 2. Setup Socket.io Gateway
setupChatGateway(server, CORS_ORIGIN);

// 3. API Routes
const apiRouter = express.Router();

// Health Check
apiRouter.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'online',
    app: 'Rakna API Server',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Public App Updates & Feature Flags Endpoint (Consumed by Flutter App)
apiRouter.get('/app/config', AdminController.getPublicAppConfig);

// ──────────────── Auth Routes ────────────────
const authRouter = express.Router();

// Rate limiter to prevent OTP spamming and brute-force attacks on login
const authLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes window
  max: 10, // max 10 requests per 5 minutes per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'لقد تجاوزت الحد المسموح من محاولات تسجيل الدخول، يرجى الانتظار 5 دقائق قبل المحاولة مجدداً.',
  },
});

authRouter.post('/send-otp', authLimiter, AuthController.sendOtp);
authRouter.post('/phone/send-otp', authLimiter, AuthController.sendOtp);
authRouter.post('/verify-otp', authLimiter, AuthController.verifyOtp);
authRouter.post('/phone/verify-otp', authLimiter, AuthController.verifyOtp);
authRouter.get('/me', authenticateOwner, AuthController.getMe);
authRouter.patch('/me', authenticateOwner, AuthController.updateMe);
authRouter.delete('/me', authenticateOwner, AuthController.deleteAccount);
authRouter.get('/privacy-settings', authenticateOwner, AuthController.getPrivacySettings);
authRouter.patch('/privacy-settings', authenticateOwner, AuthController.updatePrivacySettings);
apiRouter.use('/auth', authRouter);

// ──────────────── Cars Routes ────────────────
const carsRouter = express.Router();
carsRouter.get('/', authenticateOwner, CarsController.getCars);
carsRouter.post('/', authenticateOwner, CarsController.addCar);
carsRouter.patch('/:id', authenticateOwner, CarsController.updateCar);
carsRouter.delete('/:id', authenticateOwner, CarsController.deleteCar);
apiRouter.use('/cars', carsRouter);

// ──────────────── Tags Routes ────────────────
const tagsRouter = express.Router();
tagsRouter.get('/my-tags', authenticateOwner, TagsController.getMyTags);
tagsRouter.post('/activate', authenticateOwner, TagsController.activateTagForCar);
tagsRouter.post('/:tagCode/toggle-pause', authenticateOwner, TagsController.togglePauseTag);
tagsRouter.post('/:tagCode/unlink', authenticateOwner, TagsController.unlinkTag);
tagsRouter.post('/:tagCode/reissue-code', authenticateOwner, TagsController.reissueActivationCode);
tagsRouter.get('/:tagCode/test-signal', authenticateOwner, TagsController.testSignal);
apiRouter.use('/tags', tagsRouter);

// ──────────────── Reporter Flow Routes (Public & Anonymous) ────────────────
const reporterRouter = express.Router();

const reporterSpamLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 10, // max 10 requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'لقد قمت بإرسال عدد كبير من الطلبات، يرجى الانتظار دقيقة قبل المحاولة ثانية.',
  },
});

reporterRouter.get('/resolve-tag/:tagCode', ReporterController.resolveTag);
reporterRouter.post('/session/init', ReporterController.initSession);
reporterRouter.post('/chats', reporterSpamLimiter, ReporterController.createChat);
reporterRouter.get('/chats/:chatId/messages', ReporterController.getReporterChatMessages);
reporterRouter.post('/chats/:chatId/messages', reporterSpamLimiter, ReporterController.sendReporterMessage);
reporterRouter.post('/chats/:chatId/report', ReporterController.reportChat);
reporterRouter.post('/chats/:chatId/close', ReporterController.closeChat);
reporterRouter.patch('/chats/:chatId/messages/:messageId/view', ReporterController.markMessageViewed);
reporterRouter.get('/quick-messages', ReporterController.getQuickMessages);
apiRouter.use('/reporter', reporterRouter);

// ──────────────── Owner Chats Routes ────────────────
const chatsRouter = express.Router();
chatsRouter.get('/', authenticateOwner, ChatsController.getChats);
chatsRouter.delete('/clear-all', authenticateOwner, ChatsController.clearAll);
chatsRouter.get('/:id/messages', authenticateOwner, ChatsController.getMessages);
chatsRouter.post('/:id/reply', authenticateOwner, ChatsController.reply);
chatsRouter.post('/:id/action', authenticateOwner, ChatsController.handleAction);
chatsRouter.patch('/:id/messages/:messageId/view', authenticateOwner, ChatsController.markMessageViewed);
chatsRouter.post('/:id/block', authenticateOwner, ChatsController.block);
chatsRouter.post('/:id/report', authenticateOwner, ChatsController.reportChat);
apiRouter.use('/chats', chatsRouter);

// ──────────────── Customer Support Routes (App User) ────────────────
const supportRouter = express.Router();
supportRouter.get('/messages', authenticateOwner, SupportController.getMyMessages);
supportRouter.post('/messages', authenticateOwner, SupportController.sendMessage);
apiRouter.use('/support', supportRouter);

// ──────────────── Store & Orders Routes ────────────────
const storeRouter = express.Router();
storeRouter.get('/products', StoreController.getProducts);
storeRouter.get('/banners', StoreController.getBanners);
storeRouter.get('/governorates', StoreController.getGovernorates);
storeRouter.post('/orders', optionalOwner, StoreController.createOrder);
storeRouter.get('/orders/my-orders', authenticateOwner, StoreController.getMyOrders);
apiRouter.use('/store', storeRouter);

// ──────────────── Notifications Routes ────────────────
const notificationsRouter = express.Router();
notificationsRouter.get('/', authenticateOwner, NotificationsController.getNotifications);
notificationsRouter.patch('/mark-all-read', authenticateOwner, NotificationsController.markAllAsRead);
notificationsRouter.delete('/clear-all', authenticateOwner, NotificationsController.clearAll);
notificationsRouter.delete('/:id', authenticateOwner, NotificationsController.deleteNotification);
apiRouter.use('/notifications', notificationsRouter);

// ──────────────── Admin Dashboard Routes ────────────────
const adminRouter = express.Router();
adminRouter.post('/login', AdminController.login);
adminRouter.get('/stats', authenticateAdmin, AdminController.getStats);
adminRouter.post('/tags/batch', authenticateAdmin, AdminController.generateTagsBatch);
adminRouter.get('/tags', authenticateAdmin, AdminController.listTags);
adminRouter.get('/batches', authenticateAdmin, AdminController.listBatches);
adminRouter.post('/batches/mark-printed', authenticateAdmin, AdminController.markTagsPrinted);
adminRouter.post('/activation-codes/batch', authenticateAdmin, AdminController.generateActivationCodesBatch);
adminRouter.get('/activation-codes', authenticateAdmin, AdminController.listActivationCodes);
adminRouter.get('/orders', authenticateAdmin, AdminController.listOrders);
adminRouter.delete('/orders/clear-all', authenticateAdmin, AdminController.clearAllOrders);
adminRouter.delete('/orders/:id', authenticateAdmin, AdminController.deleteOrder);
adminRouter.patch('/orders/:id/status', authenticateAdmin, AdminController.updateOrderStatus);
adminRouter.get('/users', authenticateAdmin, AdminController.listUsers);
adminRouter.patch('/users/:id/toggle-block', authenticateAdmin, AdminController.toggleUserBlock);
adminRouter.get('/whatsapp/outbox', authenticateAdmin, AdminController.getWhatsAppOutbox);
adminRouter.patch('/whatsapp/:id/mark-sent', authenticateAdmin, AdminController.markWhatsAppSent);
adminRouter.post('/whatsapp/send-custom', authenticateAdmin, AdminController.sendCustomWhatsApp);
adminRouter.get('/whatsapp/config', authenticateAdmin, AdminController.getWhatsAppConfig);
adminRouter.post('/whatsapp/config', authenticateAdmin, AdminController.updateWhatsAppConfig);
adminRouter.post('/whatsapp/test', authenticateAdmin, AdminController.testWhatsAppGateway);
adminRouter.post('/whatsapp/:id/resend', authenticateAdmin, AdminController.resendWhatsAppMessage);
adminRouter.get('/whatsapp/qr', authenticateAdmin, AdminController.getWhatsAppQrCode);
adminRouter.get('/whatsapp/state', authenticateAdmin, AdminController.getWhatsAppState);
adminRouter.post('/whatsapp/reboot', authenticateAdmin, AdminController.rebootWhatsApp);
adminRouter.post('/whatsapp/logout', authenticateAdmin, AdminController.logoutWhatsApp);

// Customer Support Desk
adminRouter.get('/support/threads', authenticateAdmin, AdminController.getSupportThreads);
adminRouter.get('/support/threads/:threadId/messages', authenticateAdmin, AdminController.getSupportThreadMessages);
adminRouter.post('/support/threads/:threadId/reply', authenticateAdmin, AdminController.replySupportThread);
adminRouter.post('/support/threads/:threadId/close', authenticateAdmin, AdminController.closeSupportThread);

// Abuse Reports & Chat Moderation
adminRouter.get('/abuse-reports', authenticateAdmin, AdminController.getAbuseReports);
adminRouter.get('/abuse-reports/:reportId/messages', authenticateAdmin, AdminController.getReportMessages);
adminRouter.patch('/abuse-reports/:reportId/action', authenticateAdmin, AdminController.takeReportAction);

// Quick Predefined Messages Management
adminRouter.get('/quick-messages', authenticateAdmin, AdminController.listQuickMessages);
adminRouter.post('/quick-messages', authenticateAdmin, AdminController.createQuickMessage);
adminRouter.put('/quick-messages/:id', authenticateAdmin, AdminController.updateQuickMessage);
adminRouter.delete('/quick-messages/:id', authenticateAdmin, AdminController.deleteQuickMessage);
adminRouter.patch('/quick-messages/:id/toggle', authenticateAdmin, AdminController.toggleQuickMessage);

// Store Products Management
adminRouter.get('/products', authenticateAdmin, AdminController.listProducts);
adminRouter.post('/products', authenticateAdmin, AdminController.createProduct);
adminRouter.put('/products/:id', authenticateAdmin, AdminController.updateProduct);
adminRouter.patch('/products/:id/toggle-stock', authenticateAdmin, AdminController.toggleProductStock);
adminRouter.delete('/products/:id', authenticateAdmin, AdminController.deleteProduct);
adminRouter.post('/upload-image', authenticateAdmin, upload.single('image'), AdminController.uploadProductImage);

// Store Slider Banners Management
adminRouter.get('/banners', authenticateAdmin, AdminController.listBanners);
adminRouter.post('/banners', authenticateAdmin, AdminController.createBanner);
adminRouter.put('/banners/:id', authenticateAdmin, AdminController.updateBanner);
adminRouter.patch('/banners/:id/toggle', authenticateAdmin, AdminController.toggleBanner);
adminRouter.delete('/banners/:id', authenticateAdmin, AdminController.deleteBanner);

// Delivery Governorates & Shipping Management
adminRouter.get('/governorates', authenticateAdmin, AdminController.listGovernorates);
adminRouter.post('/governorates', authenticateAdmin, AdminController.createGovernorate);
adminRouter.put('/governorates/:id', authenticateAdmin, AdminController.updateGovernorate);
adminRouter.patch('/governorates/:id', authenticateAdmin, AdminController.updateGovernorate);
adminRouter.delete('/governorates/:id', authenticateAdmin, AdminController.deleteGovernorate);

// Error Tracking & System Logs
adminRouter.get('/error-logs', authenticateAdmin, AdminController.getErrorLogs);
adminRouter.patch('/error-logs/:id/toggle-resolve', authenticateAdmin, AdminController.toggleResolveErrorLog);
adminRouter.delete('/error-logs/clear-all', authenticateAdmin, AdminController.clearAllErrorLogs);
adminRouter.delete('/error-logs/:id', authenticateAdmin, AdminController.deleteErrorLog);

// Broadcast Notification to all app users
adminRouter.post('/notifications/broadcast', authenticateAdmin, AdminController.broadcastNotification);

// App Updates & Feature Flags Management
adminRouter.get('/app-config', authenticateAdmin, AdminController.getAdminAppConfig);
adminRouter.put('/app-config', authenticateAdmin, AdminController.updateAdminAppConfig);
adminRouter.post('/features', authenticateAdmin, AdminController.createFeatureFlag);
adminRouter.put('/features/:id', authenticateAdmin, AdminController.updateFeatureFlag);
adminRouter.patch('/features/:id/toggle', authenticateAdmin, AdminController.toggleFeatureFlag);
adminRouter.delete('/features/:id', authenticateAdmin, AdminController.deleteFeatureFlag);

// Database Backup Download
adminRouter.get('/database/backup', authenticateAdmin, AdminController.downloadDatabaseBackup);

apiRouter.use('/admin', adminRouter);

// Mount API Prefix (/api/v1)
app.use(process.env.API_PREFIX || '/api/v1', apiRouter);

// Global Error Handler
app.use(errorHandler);

// 4. Start Server
server.listen(PORT, () => {
  console.log(`
  ======================================================
  🚗⚡ Rakna Backend API Server is Running!
  ======================================================
  📡 Base URL:    http://localhost:${PORT}${process.env.API_PREFIX || '/api/v1'}
  🩺 Health:      http://localhost:${PORT}${process.env.API_PREFIX || '/api/v1'}/health
  🛡️  Environment: ${process.env.NODE_ENV || 'development'}
  ======================================================
  `);

  // Auto-sync all tags QR codes to production domain https://rakna.tech
  syncTagsQrCodesToProduction().catch((err) => {
    console.error('[TAGS-SYNC-STARTUP] Warning:', err?.message || err);
  });

  // فحص دوري للمحادثات القديمة وإغلاق التي مضى عليها 5 ساعات دون رد
  ChatExpiryService.sweepExpiredChats().catch(() => {});
  setInterval(() => {
    ChatExpiryService.sweepExpiredChats().catch(() => {});
  }, 5 * 60 * 1000);

  // Auto-seed default contact reasons / quick messages if database table is empty
  seedDefaultContactReasonsIfEmpty().catch((err) => {
    console.error('[REASONS-SYNC-STARTUP] Warning:', err?.message || err);
  });
});

async function seedDefaultContactReasonsIfEmpty() {
  try {
    const count = await prisma.quickMessage.count();
    if (count === 0) {
      console.log('[QUICK-MESSAGES] Seeding default contact reasons into database...');
      const defaultReasons = [
        {
          title: 'السيارة تعيقني',
          titleEn: 'Vehicle Blocking Me',
          text: 'مرحباً! سيارتك تعيق حركتي في الوقت الحالي، أرجو تحريكها لطفاً.',
          textEn: 'Hello! Your car is currently blocking my way, please move it kindly.',
          icon: 'car',
          category: 'BLOCKING',
          displayOrder: 1,
          isActive: true,
        },
        {
          title: 'الأنوار تعمل',
          titleEn: 'Headlights Left On',
          text: 'مرحباً! أردت فقط تنبيهك بأن مصابيح سيارتك الأمامية لا تزال مضاءة؛ أردت إعلامك بذلك قبل أن تنفد طاقة البطارية.',
          textEn: 'Hello! Just alerting you that your headlights are still on before the battery drains.',
          icon: 'light',
          category: 'LIGHTS',
          displayOrder: 2,
          isActive: true,
        },
        {
          title: 'حدث شيء للسيارة',
          titleEn: 'Something Happened to Vehicle',
          text: 'مرحباً! لاحظت أمراً يستدعي انتباهك بخصوص سيارتك، أردت إبلاغك للتحقق منها.',
          textEn: 'Hello! I noticed something requiring your attention regarding your vehicle, please check it.',
          icon: 'warning',
          category: 'EMERGENCY',
          displayOrder: 3,
          isActive: true,
        },
        {
          title: 'أعمال أو إنشاءات',
          titleEn: 'Roadwork or Construction',
          text: 'تنبيه: ستبدأ أعمال الطريق هنا غداً في الساعة السابعة صباحاً، وقد يتم سحب السيارات المتوقفة.',
          textEn: 'Notice: Roadwork will start here tomorrow at 7:00 AM, and parked cars may be towed.',
          icon: 'construction',
          category: 'GENERAL',
          displayOrder: 4,
          isActive: true,
        },
        {
          title: 'سبب آخر',
          titleEn: 'Other Reason',
          text: 'مرحباً! أتواصل معك بخصوص سيارتك المتوقفة.',
          textEn: 'Hello! I am reaching out regarding your parked vehicle.',
          icon: 'more',
          category: 'GENERAL',
          displayOrder: 5,
          isActive: true,
        },
      ];

      for (const r of defaultReasons) {
        await prisma.quickMessage.create({ data: r });
      }
      console.log('✅ Default contact reasons seeded successfully!');
    } else {
      // Backfill English fields once for existing rows that don't have titleEn/textEn yet
      const existing = await prisma.quickMessage.findMany();
      for (const msg of existing) {
        if (msg.titleEn && msg.textEn) continue;
        const t = (msg.title || '').trim();
        let fallbackTitleEn = msg.titleEn;
        let fallbackTextEn = msg.textEn;

        if (msg.category === 'LIGHTS' || t.includes('نور') || t.includes('أنوار')) {
          fallbackTitleEn = fallbackTitleEn || 'Headlights Left On';
          fallbackTextEn = fallbackTextEn || 'Hello! Just alerting you that your headlights are still on before the battery drains.';
        } else if (msg.category === 'BLOCKING' || t.includes('تعيق') || t.includes('قفل') || t.includes('عربيه')) {
          fallbackTitleEn = fallbackTitleEn || 'Vehicle Blocking Me';
          fallbackTextEn = fallbackTextEn || 'Hello! Your car is currently blocking my way, please move it kindly.';
        } else if (msg.category === 'EMERGENCY' || t.includes('حدث') || t.includes('طارئ')) {
          fallbackTitleEn = fallbackTitleEn || 'Something Happened to Vehicle';
          fallbackTextEn = fallbackTextEn || 'Hello! I noticed something requiring your attention regarding your vehicle, please check it.';
        } else if (msg.icon === 'construction' || t.includes('أعمال') || t.includes('إنشاء')) {
          fallbackTitleEn = fallbackTitleEn || 'Roadwork or Construction';
          fallbackTextEn = fallbackTextEn || 'Notice: Roadwork will start here soon, and parked cars may be towed.';
        } else if (msg.icon === 'more' || t.includes('آخر')) {
          fallbackTitleEn = fallbackTitleEn || 'Other Reason';
          fallbackTextEn = fallbackTextEn || 'Hello! I am reaching out regarding your parked vehicle.';
        }

        if (fallbackTitleEn !== msg.titleEn || fallbackTextEn !== msg.textEn) {
          await prisma.quickMessage.update({
            where: { id: msg.id },
            data: {
              ...(fallbackTitleEn ? { titleEn: fallbackTitleEn } : {}),
              ...(fallbackTextEn ? { textEn: fallbackTextEn } : {}),
            },
          });
        }
      }
    }
  } catch (err: any) {
    console.warn('[QUICK-MESSAGES] Seeding error:', err?.message || err);
  }
}

export default app;
