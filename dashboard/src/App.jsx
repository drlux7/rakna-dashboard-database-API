import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  LayoutDashboard,
  QrCode,
  Printer,
  Package,
  Car,
  Users,
  LogOut,
  RefreshCw,
  CheckCircle2,
  Clock,
  Truck,
  MapPin,
  ShieldCheck,
  Search,
  Filter,
  PlusCircle,
  ExternalLink,
  ChevronRight,
  TrendingUp,
  AlertCircle,
  Eye,
  EyeOff,
  Radio,
  Download,
  UploadCloud,
  Lock,
  Layers,
  MessageSquare,
  Send,
  Copy,
  Smartphone,
  Settings,
  Key,
  Globe,
  Zap,
  Check,
  AlertTriangle,
  Play,
  HelpCircle,
  Edit3,
  RotateCcw,
  Sparkles,
  Headphones,
  ShieldAlert,
  Flag,
  X,
  Ban,
  MessageCircle,
  CheckCheck,
  Trash2,
  ShoppingBag,
  Tag,
  Percent,
  Flame,
  Upload,
  Image as ImageIcon,
  Mail,
  Bell,
  Megaphone,
  Database,
} from 'lucide-react';
import { api } from './services/api';
import StickerTemplateVisual from './components/StickerTemplateVisual';

// Helper to parse structured support ticket content
const parseTicketContent = (content) => {
  if (!content || typeof content !== 'string') {
    return { problemType: '', phone: '', email: '', description: '', isStructured: false };
  }

  let problemType = '';
  let phone = '';
  let email = '';
  let description = content;
  let isStructured = false;

  const typeMatch = content.match(/📌 نوع المشكلة:\s*([^\n\r]+)/);
  if (typeMatch) {
    problemType = typeMatch[1].trim();
    isStructured = true;
  }

  const phoneMatch = content.match(/📱 هاتف العميل \(واتساب\):\s*([^\n\r]+)/) || content.match(/📱 رقم الهاتف.*?:\s*([^\n\r]+)/);
  if (phoneMatch) {
    phone = phoneMatch[1].trim();
    isStructured = true;
  }

  const emailMatch = content.match(/✉️ البريد الإلكتروني:\s*([^\n\r]+)/) || content.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  if (emailMatch) {
    email = (emailMatch[1] || emailMatch[0]).trim();
    isStructured = true;
  }

  const descMatch = content.match(/📝 تفاصيل المشكلة:\s*([\s\S]+)/);
  if (descMatch) {
    description = descMatch[1].trim();
    isStructured = true;
  }

  return { problemType, phone, email, description, isStructured };
};

// Generate a guaranteed new sequential batch name that doesn't collide with existing batches
const buildNextBatchName = (prefix, existingNames = []) => {
  const year = new Date().getFullYear();
  const existingSet = new Set(
    (existingNames || []).map((n) => String(n || '').trim().toUpperCase()).filter(Boolean)
  );
  let seq = 1;
  const regex = new RegExp(`^${prefix}-${year}-(\\d+)$`, 'i');
  existingSet.forEach((name) => {
    const match = name.match(regex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!Number.isNaN(num) && num >= seq) seq = num + 1;
    }
  });
  let candidate = `${prefix}-${year}-${String(seq).padStart(3, '0')}`;
  while (existingSet.has(candidate.toUpperCase())) {
    seq += 1;
    candidate = `${prefix}-${year}-${String(seq).padStart(3, '0')}`;
  }
  return candidate;
};

// Group raw tags list by batchNumber as a fallback if /admin/batches is unavailable
const groupTagsIntoBatches = (tagsList = []) => {
  const groups = new Map();
  for (const t of tagsList) {
    const key = (t.batchNumber || '').trim() || 'UNBATCHED';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const result = Array.from(groups.entries()).map(([batchNumber, list]) => {
    const totalCount = list.length;
    const inStockCount = list.filter((t) => t.status === 'IN_STOCK').length;
    const activeCount = list.filter((t) => t.status === 'ACTIVE').length;
    const printedTagsCount = list.filter((t) => t.isPrinted).length;
    const unprintedTagsCount = totalCount - printedTagsCount;
    const types = new Set(list.map((t) => t.tagType));
    const tagType = types.size > 1 ? 'MIXED' : (list[0]?.tagType || 'TRUNK_BADGE');
    const nfcCount = list.filter((t) => t.hasNfc !== false).length;
    const qrOnlyCount = list.filter((t) => t.hasNfc === false).length;
    const techType = nfcCount > 0 && qrOnlyCount > 0 ? 'MIXED' : qrOnlyCount > 0 ? 'QR_ONLY' : 'NFC_QR';
    const earliestCreatedAt = list
      .map((t) => new Date(t.createdAt || Date.now()).getTime())
      .reduce((a, b) => Math.min(a, b), Date.now());
    const latestPrintedAt = list
      .map((t) => (t.printedAt ? new Date(t.printedAt).getTime() : 0))
      .reduce((a, b) => Math.max(a, b), 0);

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
      isPrinted: totalCount > 0 && printedTagsCount === totalCount,
      printedAt: latestPrintedAt ? new Date(latestPrintedAt).toISOString() : null,
      printCount: printedTagsCount > 0 ? 1 : 0,
      createdAt: new Date(earliestCreatedAt).toISOString(),
      tags: list,
    };
  });
  result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return result;
};

export default function App() {
  const [admin, setAdmin] = useState(api.admin);
  const [token, setToken] = useState(api.token);
  const [currentTab, setCurrentTab] = useState('overview');

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Data states
  const [stats, setStats] = useState(null);
  const [tags, setTags] = useState([]);
  const [orders, setOrders] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [whatsappMessages, setWhatsappMessages] = useState([]);
  const [whatsappStats, setWhatsappStats] = useState({ total: 0, sent: 0, queued: 0 });
  const [customPhone, setCustomPhone] = useState('+20');
  const [customText, setCustomText] = useState('');
  const [customSending, setCustomSending] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // Filters
  const [tagFilter, setTagFilter] = useState('ALL');
  const [tagSearch, setTagSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState('ALL');
  const [govFilter, setGovFilter] = useState('ALL');

  // Generator Sub-Tabs & Forms
  const [genSubTab, setGenSubTab] = useState('stickers'); // 'stickers' | 'activation_cards'

  // Vehicle Stickers (Tags) Generator
  const [genQuantity, setGenQuantity] = useState(10);
  const [genType, setGenType] = useState('TRUNK_BADGE');
  const [genHasNfc, setGenHasNfc] = useState(true); // true = NFC + QR, false = QR only
  const [genBatch, setGenBatch] = useState(() => buildNextBatchName('BATCH', []));
  const [lastGeneratedBatch, setLastGeneratedBatch] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedTags, setGeneratedTags] = useState([]);

  // Batches Management & Selective Printing Screen
  const [tagBatches, setTagBatches] = useState([]);
  const [batchFilter, setBatchFilter] = useState('ALL'); // 'ALL' | 'UNPRINTED' | 'PARTIAL' | 'PRINTED'
  const [batchTechFilter, setBatchTechFilter] = useState('ALL'); // 'ALL' | 'NFC_QR' | 'QR_ONLY'
  const [batchSearch, setBatchSearch] = useState('');
  const [selectedBatchName, setSelectedBatchName] = useState(null);
  const [batchTagFilter, setBatchTagFilter] = useState('ALL'); // 'ALL' | 'UNPRINTED' | 'PRINTED' | 'IN_STOCK'
  const [batchTagSearch, setBatchTagSearch] = useState('');
  const [selectedTagIdsByBatch, setSelectedTagIdsByBatch] = useState({});

  // Activation Codes (Packaging Cards) Generator
  const [actQuantity, setActQuantity] = useState(25);
  const [actBatch, setActBatch] = useState(() => buildNextBatchName('ACT-BATCH', []));
  const [lastGeneratedActBatch, setLastGeneratedActBatch] = useState('');
  const [isGeneratingAct, setIsGeneratingAct] = useState(false);
  const [generatedActCodes, setGeneratedActCodes] = useState([]);
  const [activationCodesList, setActivationCodesList] = useState([]);
  const [actFilter, setActFilter] = useState('ALL');
  const [actSearch, setActSearch] = useState('');

  // Interactive Print Studio State
  const [isPrintStudioOpen, setIsPrintStudioOpen] = useState(false);
  const [printStudioType, setPrintStudioType] = useState('stickers'); // 'stickers' | 'activation_cards'
  const [printStudioTitle, setPrintStudioTitle] = useState('');
  const [printStudioSubtitle, setPrintStudioSubtitle] = useState('');
  const [printStudioItems, setPrintStudioItems] = useState([]);
  const [printStudioContext, setPrintStudioContext] = useState(null); // { batchNumber, tagIds, markFullBatch }
  const [printColumns, setPrintColumns] = useState(3);
  const [printShowCutLines, setPrintShowCutLines] = useState(true);
  const [printShowHeader, setPrintShowHeader] = useState(true);
  const [printUseTemplate, setPrintUseTemplate] = useState(true);
  const [printShowTagCode, setPrintShowTagCode] = useState(true);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isShippingSlipOpen, setIsShippingSlipOpen] = useState(false);
  const [selectedOrderForShipping, setSelectedOrderForShipping] = useState(null);

  // App Updates & Feature Flags State
  const [appConfig, setAppConfig] = useState({
    latestVersion: '1.0.0',
    minSupportedVersion: '1.0.0',
    forceUpdate: false,
    isUpdateActive: false,
    updateTitle: 'تحديث جديد متوفر',
    updateNotes: 'يتوفر إصدار جديد من تطبيق ركنة يتضمن تحسينات في الأداء والأمان.',
    androidStoreUrl: 'https://play.google.com/store/apps/details?id=tech.rakna.app',
    iosStoreUrl: 'https://apps.apple.com/app/rakna/id0000000000',
    maintenanceMode: false,
    maintenanceMessage: 'التطبيق تحت الصيانة حالياً لتحسين الخدمة، سنعود خلال دقائق.',
  });
  const [appFeatures, setAppFeatures] = useState([]);
  const [isSavingAppConfig, setIsSavingAppConfig] = useState(false);
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);
  const [showAddFeatureForm, setShowAddFeatureForm] = useState(false);
  const [isCreatingFeature, setIsCreatingFeature] = useState(false);
  const [featureFilterCat, setFeatureFilterCat] = useState('ALL');
  const [featureSearch, setFeatureSearch] = useState('');
  const [newFeatureForm, setNewFeatureForm] = useState({
    key: '',
    titleAr: '',
    titleEn: '',
    description: '',
    category: 'GENERAL',
    isEnabled: true,
  });

  const [waConfig, setWaConfig] = useState({
    provider: 'BAILEYS',
    isAutoSendEnabled: true,
    greenApiIdInstance: '',
    greenApiToken: '',
    greenApiHost: 'https://api.green-api.com',
    metaToken: '',
    metaPhoneNumberId: '',
    ultraMsgInstanceId: '',
    ultraMsgToken: '',
    customEndpoint: '',
    customAuthHeader: '',
    otpTemplate:
      '🚗 *ركنة | كود التحقق*\n\nكود التحقق لتسجيل الدخول إلى حسابك هو: *{code}*\n\n⏱️ الكود صالح لمدة 10 دقائق.\n🔒 لا تشارك هذا الرمز مع أي شخص لحماية حسابك وسياراتك.\n\n_شكراً لاستخدامك ركنة (Rakna)_',
  });
  const DEFAULT_OTP_TEMPLATE =
    '🚗 *ركنة | كود التحقق*\n\nكود التحقق لتسجيل الدخول إلى حسابك هو: *{code}*\n\n⏱️ الكود صالح لمدة 10 دقائق.\n🔒 لا تشارك هذا الرمز مع أي شخص لحماية حسابك وسياراتك.\n\n_شكراً لاستخدامك ركنة (Rakna)_';
  const [otpTemplate, setOtpTemplate] = useState(DEFAULT_OTP_TEMPLATE);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [isSavingWaConfig, setIsSavingWaConfig] = useState(false);
  const [testOtpPhone, setTestOtpPhone] = useState('+2010');
  const [isTestingWa, setIsTestingWa] = useState(false);
  const [testFeedback, setTestFeedback] = useState(null);

  // Green-API QR Code & Pairing State
  const [qrImage, setQrImage] = useState(null);
  const [qrType, setQrType] = useState(null);
  const [instanceState, setInstanceState] = useState('notAuthorized');
  const [isLoadingQr, setIsLoadingQr] = useState(false);

  // Customer Support State
  const [supportThreads, setSupportThreads] = useState([]);
  const [selectedSupportUserId, setSelectedSupportUserId] = useState(null);
  const [selectedSupportTicket, setSelectedSupportTicket] = useState(null);
  const [supportFilter, setSupportFilter] = useState('ALL'); // 'ALL' | 'OPEN' | 'CLOSED'
  const [isClosingThread, setIsClosingThread] = useState(false);
  const [supportMessages, setSupportMessages] = useState([]);
  const [selectedSupportUser, setSelectedSupportUser] = useState(null);
  const [supportReplyText, setSupportReplyText] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isLoadingSupportMsgs, setIsLoadingSupportMsgs] = useState(false);
  const [supportSearch, setSupportSearch] = useState('');

  // Abuse Reports & Moderation State
  const [abuseReports, setAbuseReports] = useState([]);
  const [abuseFilter, setAbuseFilter] = useState('ALL');
  const [activeReportDetails, setActiveReportDetails] = useState(null);
  const [isLoadingReportDetails, setIsLoadingReportDetails] = useState(false);
  const [isActingReport, setIsActingReport] = useState(false);

  // Predefined Quick Messages State
  const [quickMessagesList, setQuickMessagesList] = useState([]);
  const [isLoadingQuickMessages, setIsLoadingQuickMessages] = useState(false);
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [editingQuickMsg, setEditingQuickMsg] = useState(null);
  const [quickForm, setQuickForm] = useState({
    title: '',
    titleEn: '',
    text: '',
    textEn: '',
    category: 'BLOCKING',
    icon: 'car',
    isActive: true,
    displayOrder: 0,
  });
  const [isSavingQuickMsg, setIsSavingQuickMsg] = useState(false);

  // Store Products State
  const [productsList, setProductsList] = useState([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productForm, setProductForm] = useState({
    name: '',
    subtitle: '',
    price: 149,
    originalPrice: 189,
    discountPercent: 21,
    badgeText: 'هيكل مدرع مقاوم للعوامل الجوية',
    imageAsset: 'assets/images/store/tag_trunk.jpg',
    description: '',
    featuresText: 'شريحة NFC مدمجة معززة لسرعة القراءة في ثانية واحدة\nرمز QR محمي بطبقة كربونية مضادة للخدش والأتربة\nمقاوم للماء وغسيل السيارات وموجات الحرارة العالية\nلاصق 3M قوي جداً لا يترك أي أثر عند الإزالة',
    inStock: true,
    sortOrder: 1,
  });
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const imageFileInputRef = useRef(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Store Slider Banners State
  const [storeSubTab, setStoreSubTab] = useState('products'); // 'products' | 'slider'
  const [bannersList, setBannersList] = useState([]);
  const [isLoadingBanners, setIsLoadingBanners] = useState(false);
  const [bannerModalOpen, setBannerModalOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState(null);
  const [bannerForm, setBannerForm] = useState({
    image: 'assets/images/store/tag_trunk.jpg',
    title: '',
    location: '',
    subtitle: '',
    badge: '',
    sortOrder: 1,
    isActive: true,
  });
  const [isSavingBanner, setIsSavingBanner] = useState(false);
  const bannerFileInputRef = useRef(null);
  const [isUploadingBannerImage, setIsUploadingBannerImage] = useState(false);

  // Error Tracking State & Actions
  const [errorLogsList, setErrorLogsList] = useState([]);
  const [isLoadingErrorLogs, setIsLoadingErrorLogs] = useState(false);
  const [unresolvedErrorCount, setUnresolvedErrorCount] = useState(0);
  const [expandedLogId, setExpandedLogId] = useState(null);
  const [errorLevelFilter, setErrorLevelFilter] = useState('ALL'); // 'ALL' | 'UNRESOLVED' | 'RESOLVED'

  // Governorates & Shipping state
  const [governorates, setGovernorates] = useState([]);
  const [loadingGovs, setLoadingGovs] = useState(false);
  const [govSearch, setGovSearch] = useState('');
  const [govStatusFilter, setGovStatusFilter] = useState('ALL'); // 'ALL', 'ACTIVE', 'INACTIVE'
  const [govFeeFilter, setGovFeeFilter] = useState('ALL'); // 'ALL', 'FREE', 'PAID'
  const [govModalOpen, setGovModalOpen] = useState(false);
  const [editingGov, setEditingGov] = useState(null);
  const [govForm, setGovForm] = useState({
    nameAr: '',
    nameEn: '',
    shippingFee: 0,
    deliveryTime: 'خلال 24-48 ساعة',
    isActive: true,
    sortOrder: 0,
  });
  const [isSavingGov, setIsSavingGov] = useState(false);

  // Broadcast Notification State
  const [broadcastModalOpen, setBroadcastModalOpen] = useState(false);
  const [broadcastForm, setBroadcastForm] = useState({ title: '', message: '' });
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);

  const loadGovernorates = async () => {
    if (!token) return;
    setLoadingGovs(true);
    try {
      const res = await api.getGovernorates();
      if (res && res.success && res.governorates) {
        setGovernorates(res.governorates);
      }
    } catch (err) {
      console.error('Failed to load governorates:', err);
    } finally {
      setLoadingGovs(false);
    }
  };

  const handleOpenAddGov = () => {
    setEditingGov(null);
    setGovForm({
      nameAr: '',
      nameEn: '',
      shippingFee: 0,
      deliveryTime: 'خلال 24-48 ساعة',
      isActive: true,
      sortOrder: (governorates.length || 0) + 1,
    });
    setGovModalOpen(true);
  };

  const handleOpenEditGov = (gov) => {
    setEditingGov(gov);
    setGovForm({
      nameAr: gov.nameAr,
      nameEn: gov.nameEn,
      shippingFee: gov.shippingFee,
      deliveryTime: gov.deliveryTime,
      isActive: gov.isActive,
      sortOrder: gov.sortOrder ?? 0,
    });
    setGovModalOpen(true);
  };

  const handleSaveGov = async (e) => {
    e.preventDefault();
    if (!govForm.nameAr.trim()) {
      alert('يرجى إدخال اسم المحافظة بالعربية');
      return;
    }
    setIsSavingGov(true);
    try {
      if (editingGov) {
        const res = await api.updateGovernorate(editingGov.id, govForm);
        if (res.success) {
          showToast(`تم تحديث بيانات محافظة ${govForm.nameAr} بنجاح ✨`);
          setGovModalOpen(false);
          loadGovernorates();
        }
      } else {
        const res = await api.createGovernorate(govForm);
        if (res.success) {
          showToast(`تمت إضافة محافظة ${govForm.nameAr} لقائمة الشحن بنجاح 🎉`);
          setGovModalOpen(false);
          loadGovernorates();
        }
      }
    } catch (err) {
      alert(err.message || 'تعذر حفظ بيانات المحافظة');
    } finally {
      setIsSavingGov(false);
    }
  };

  const handleToggleGovStatus = async (gov) => {
    try {
      const newStatus = !gov.isActive;
      const res = await api.toggleGovernorate(gov.id, newStatus);
      if (res.success) {
        showToast(newStatus ? `تم تفعيل التوصيل لمحافظة ${gov.nameAr} ✅` : `تم تعطيل التوصيل لمحافظة ${gov.nameAr} ⏸️`);
        setGovernorates((prev) =>
          prev.map((g) => (g.id === gov.id ? { ...g, isActive: newStatus } : g))
        );
      }
    } catch (err) {
      showToast('تعذر تحديث حالة تفعيل المحافظة');
    }
  };

  const handleDeleteGov = async (gov) => {
    if (!window.confirm(`هل أنت متأكد من حذف محافظة "${gov.nameAr}" من قائمة الشحن والتوصيل؟`)) {
      return;
    }
    try {
      const res = await api.deleteGovernorate(gov.id);
      if (res.success) {
        showToast(`تم حذف محافظة ${gov.nameAr} بنجاح 🗑️`);
        setGovernorates((prev) => prev.filter((g) => g.id !== gov.id));
      }
    } catch (err) {
      alert(err.message || 'تعذر حذف المحافظة');
    }
  };

  const loadErrorLogs = async () => {
    setIsLoadingErrorLogs(true);
    try {
      const res = await api.getErrorLogs();
      if (res && res.success) {
        setErrorLogsList(res.data || []);
        setUnresolvedErrorCount(res.pagination?.unresolvedCount || 0);
      }
    } catch (err) {
      console.error('Failed to load error logs:', err);
    } finally {
      setIsLoadingErrorLogs(false);
    }
  };

  const handleToggleResolveError = async (id) => {
    try {
      await api.toggleResolveErrorLog(id);
      loadErrorLogs();
    } catch (err) {
      alert(err.message || 'تعذر تحديث حالة الخطأ');
    }
  };

  const handleDeleteErrorLog = async (id) => {
    if (!window.confirm('هل أنت متأكد من حذف سجل هذا الخطأ؟')) return;
    try {
      await api.deleteErrorLog(id);
      loadErrorLogs();
    } catch (err) {
      alert(err.message || 'تعذر حذف سجل الخطأ');
    }
  };

  const handleClearAllErrors = async () => {
    if (!window.confirm('هل أنت متأكد من مسح كافة سجلات الأخطاء؟')) return;
    try {
      await api.clearAllErrorLogs();
      loadErrorLogs();
    } catch (err) {
      alert(err.message || 'تعذر مسح سجلات الأخطاء');
    }
  };

  const resolveProductImageUrl = (asset) => {
    if (!asset || typeof asset !== 'string' || !asset.trim()) return null;
    const clean = asset.trim();
    if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
    const backendHost = (typeof window !== 'undefined' && window.location.hostname !== 'localhost') ? 'https://api.rakna.tech' : 'http://localhost:5000';
    if (clean.startsWith('/uploads/')) return `${backendHost}${clean}`;
    if (clean.startsWith('uploads/')) return `${backendHost}/${clean}`;
    if (clean.includes('tag_trunk')) return `${backendHost}/uploads/tag_trunk.jpg`;
    if (clean.includes('tag_glass')) return `${backendHost}/uploads/tag_glass.jpg`;
    if (clean.includes('tag_scan')) return `${backendHost}/uploads/tag_scan.jpg`;
    return clean;
  };

  const handleImageFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsUploadingImage(true);
      const res = await api.uploadProductImage(file);
      if (res && res.success && res.url) {
        setProductForm((prev) => ({ ...prev, imageAsset: res.url }));
        showToast('تم رفع صورة المنتج بنجاح 🖼️✨');
      }
    } catch (err) {
      showToast('فشل رفع الصورة: ' + (err.message || 'خطأ غير معروف'));
    } finally {
      setIsUploadingImage(false);
      e.target.value = '';
    }
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const loadAllData = async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      const [statsRes, tagsRes, batchesRes, ordersRes, usersRes, waRes, govsRes, waConfRes, supportRes, abuseRes, quickRes, prodRes, banRes, actRes, appConfRes] = await Promise.all([
        api.getStats().catch(() => null),
        api.listTags().catch(() => null),
        api.listBatches().catch(() => null),
        api.listOrders().catch(() => null),
        api.listUsers().catch(() => null),
        api.getWhatsAppOutbox().catch(() => null),
        api.getGovernorates().catch(() => null),
        api.getWhatsAppConfig().catch(() => null),
        api.getSupportThreads().catch(() => null),
        api.getAbuseReports('ALL').catch(() => null),
        api.getQuickMessages().catch(() => null),
        api.getProducts().catch(() => null),
        api.getBanners().catch(() => null),
        api.listActivationCodes().catch(() => null),
        api.getAppConfig().catch(() => null),
      ]);

      if (statsRes && statsRes.stats) setStats(statsRes.stats);
      if (tagsRes && tagsRes.tags) setTags(tagsRes.tags);

      const resolvedBatches = (batchesRes && Array.isArray(batchesRes.batches))
        ? batchesRes.batches
        : (tagsRes && tagsRes.tags ? groupTagsIntoBatches(tagsRes.tags) : []);
      setTagBatches(resolvedBatches);

      if (resolvedBatches.length > 0) {
        setSelectedBatchName((prev) => {
          if (prev && resolvedBatches.some((b) => b.batchNumber === prev)) return prev;
          return resolvedBatches[0].batchNumber;
        });
      }

      const existingBatchNames = [
        ...resolvedBatches.map((b) => b.batchNumber),
        ...(tagsRes?.tags || []).map((t) => t.batchNumber),
      ].filter(Boolean);
      setGenBatch((prev) => {
        const normalized = (prev || '').trim().toUpperCase();
        const exists = existingBatchNames.some((n) => String(n).trim().toUpperCase() === normalized);
        if (!normalized || exists) {
          return buildNextBatchName('BATCH', existingBatchNames);
        }
        return prev;
      });

      if (ordersRes && ordersRes.orders) setOrders(ordersRes.orders);
      if (usersRes && usersRes.users) setUsersList(usersRes.users);
      if (actRes && actRes.codes) {
        setActivationCodesList(actRes.codes);
        const existingActNames = actRes.codes.map((c) => c.batchNumber).filter(Boolean);
        setActBatch((prev) => {
          const normalized = (prev || '').trim().toUpperCase();
          const exists = existingActNames.some((n) => String(n).trim().toUpperCase() === normalized);
          if (!normalized || exists) {
            return buildNextBatchName('ACT-BATCH', existingActNames);
          }
          return prev;
        });
      }
      if (govsRes && govsRes.governorates) setGovernorates(govsRes.governorates);
      if (waRes && waRes.messages) {
        setWhatsappMessages(waRes.messages);
        if (waRes.stats) setWhatsappStats(waRes.stats);
      }
      if (waConfRes && waConfRes.config) {
        setWaConfig((prev) => ({ ...prev, ...waConfRes.config }));
        if (waConfRes.config.otpTemplate) {
          setOtpTemplate(waConfRes.config.otpTemplate);
        }
      }
      if (supportRes && supportRes.threads) {
        setSupportThreads(supportRes.threads);
        if (!selectedSupportUserId && supportRes.threads.length > 0) {
          setSelectedSupportUserId(supportRes.threads[0].userId);
          loadSupportMessages(supportRes.threads[0].userId, true);
        }
      }
      if (abuseRes && abuseRes.reports) {
        setAbuseReports(abuseRes.reports);
      }
      if (quickRes) {
        setQuickMessagesList(quickRes.data || quickRes.messages || []);
      }
      if (prodRes && prodRes.products) {
        setProductsList(prodRes.products);
      }
      if (banRes && banRes.banners) {
        setBannersList(banRes.banners);
      }
      if (appConfRes && appConfRes.config) {
        setAppConfig((prev) => ({ ...prev, ...appConfRes.config }));
      }
      if (appConfRes && Array.isArray(appConfRes.features)) {
        setAppFeatures(appConfRes.features);
      }
    } catch (err) {
      console.error('Data load error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadQrAndState = async () => {
    setIsLoadingQr(true);
    try {
      const res = await api.getWhatsAppQrCode();
      if (res && res.qrData) {
        setQrType(res.qrData.type);
        if (res.qrData.type === 'qrCode' && res.qrData.message) {
          const qrSrc = res.qrData.message.startsWith('data:')
            ? res.qrData.message
            : `data:image/png;base64,${res.qrData.message}`;
          setQrImage(qrSrc);
        } else if (res.qrData.type === 'alreadyLogged') {
          setInstanceState('authorized');
          setQrImage(null);
        }
      }
      if (res && res.state) {
        setInstanceState(res.state.stateInstance);
      }
    } catch (err) {
      console.error('QR Load error:', err);
    } finally {
      setIsLoadingQr(false);
    }
  };

  useEffect(() => {
    const handleUnauthorized = () => {
      setToken(null);
      setAuthError('انتهت صلاحية الجلسة، يرجى تسجيل الدخول مرة أخرى');
    };
    window.addEventListener('rakna-admin-unauthorized', handleUnauthorized);
    return () => window.removeEventListener('rakna-admin-unauthorized', handleUnauthorized);
  }, []);

  useEffect(() => {
    if (token) {
      loadAllData();
    }
  }, [token]);

  useEffect(() => {
    let interval;
    if (token && currentTab === 'whatsapp' && (waConfig.provider === 'BAILEYS' || waConfig.provider === 'GREEN_API')) {
      loadQrAndState();
      interval = setInterval(async () => {
        try {
          const res = await api.getWhatsAppState();
          if (res && res.state) {
            setInstanceState(res.state.stateInstance);
            if (res.state.stateInstance === 'authorized') {
              setQrImage(null);
            } else {
              await loadQrAndState();
            }
          }
        } catch (_) { }
      }, 4500);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [token, currentTab, waConfig.provider]);

  useEffect(() => {
    let interval;
    if (token && currentTab === 'support') {
      loadSupportThreads(true);
      if (selectedSupportUserId) {
        loadSupportMessages(selectedSupportUserId, true);
      }
      interval = setInterval(() => {
        loadSupportThreads(true);
        if (selectedSupportUserId) {
          loadSupportMessages(selectedSupportUserId, true);
        }
      }, 3500);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [token, currentTab, selectedSupportUserId]);

  useEffect(() => {
    if (token && currentTab === 'abuse') {
      loadAbuseReports();
    }
  }, [token, currentTab, abuseFilter]);

  useEffect(() => {
    if (token && currentTab === 'quick_messages') {
      loadQuickMessages();
    }
  }, [token, currentTab]);

  useEffect(() => {
    if (token && currentTab === 'store') {
      loadProducts();
    }
  }, [token, currentTab]);

  useEffect(() => {
    if (token && (currentTab === 'shipping_govs' || currentTab === 'orders' || currentTab === 'store')) {
      loadGovernorates();
    }
  }, [token, currentTab]);

  useEffect(() => {
    if (token && currentTab === 'error_logs') {
      loadErrorLogs();
    }
  }, [token, currentTab]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');
    try {
      const res = await api.login(loginEmail, loginPassword);
      if (res.success) {
        setToken(res.token);
        setAdmin(res.admin);
        showToast('تم تسجيل الدخول بنجاح كمدير للنظام ✨');
      }
    } catch (err) {
      setLoginError(err.message || 'بيانات الدخول غير صحيحة');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSaveAppConfig = async (e) => {
    e.preventDefault();
    setIsSavingAppConfig(true);
    try {
      const res = await api.updateAppConfig(appConfig);
      if (res.success && res.config) {
        setAppConfig((prev) => ({ ...prev, ...res.config }));
        showToast(res.message || 'تم حفظ إعدادات التحديث والصيانة بنجاح ✅');
      }
    } catch (err) {
      alert(err.message || 'تعذر حفظ إعدادات التحديث');
    } finally {
      setIsSavingAppConfig(false);
    }
  };

  const handleDownloadBackup = async (format = 'db') => {
    if (isDownloadingBackup) return;
    setIsDownloadingBackup(true);
    try {
      const res = await api.downloadDatabaseBackup(format);
      showToast(`تم تحميل النسخة الاحتياطية (${res.filename}) بنجاح 💾✅`);
    } catch (err) {
      alert(err.message || 'تعذر تحميل النسخة الاحتياطية من قاعدة البيانات');
    } finally {
      setIsDownloadingBackup(false);
    }
  };

  const handleToggleFeatureFlag = async (feature) => {
    setAppFeatures((prev) =>
      prev.map((f) => (f.id === feature.id ? { ...f, isEnabled: !f.isEnabled } : f))
    );
    try {
      const res = await api.toggleFeatureFlag(feature.id);
      if (res.success && res.feature) {
        setAppFeatures((prev) =>
          prev.map((f) => (f.id === feature.id ? res.feature : f))
        );
        showToast(res.message || 'تم تحديث حالة الخاصية ✅');
      }
    } catch (err) {
      setAppFeatures((prev) =>
        prev.map((f) => (f.id === feature.id ? { ...f, isEnabled: feature.isEnabled } : f))
      );
      alert(err.message || 'تعذر تحديث حالة الخاصية');
    }
  };

  const handleCreateFeatureFlag = async (e) => {
    e.preventDefault();
    if (!newFeatureForm.key.trim() || !newFeatureForm.titleAr.trim()) return;
    setIsCreatingFeature(true);
    try {
      const res = await api.createFeatureFlag(newFeatureForm);
      if (res.success && res.feature) {
        setAppFeatures((prev) => [...prev, res.feature]);
        setNewFeatureForm({
          key: '',
          titleAr: '',
          titleEn: '',
          description: '',
          category: 'GENERAL',
          isEnabled: true,
        });
        setShowAddFeatureForm(false);
        showToast(res.message || 'تمت إضافة الخاصية بنجاح ✅');
      }
    } catch (err) {
      alert(err.message || 'تعذر إضافة الخاصية');
    } finally {
      setIsCreatingFeature(false);
    }
  };

  const handleDeleteFeatureFlag = async (feature) => {
    if (!window.confirm(`هل تريد حذف الخاصية "${feature.titleAr}"؟`)) return;
    try {
      const res = await api.deleteFeatureFlag(feature.id);
      if (res.success) {
        setAppFeatures((prev) => prev.filter((f) => f.id !== feature.id));
        showToast('تم حذف الخاصية بنجاح');
      }
    } catch (err) {
      alert(err.message || 'تعذر حذف الخاصية');
    }
  };

  const handleLogout = () => {
    api.logout();
    setToken(null);
    setAdmin(null);
  };

  const handleGenerateBatch = async (e) => {
    e.preventDefault();
    setIsGenerating(true);
    try {
      const existingNames = tagBatches.map((b) => b.batchNumber).filter(Boolean);
      const batchToCreate = (genBatch || '').trim() || buildNextBatchName('BATCH', existingNames);
      const res = await api.generateTagsBatch(Number(genQuantity), genType, batchToCreate, genHasNfc);
      if (res.success) {
        const createdBatchName = res.batchNumber || batchToCreate;
        setGeneratedTags(res.tags);
        setLastGeneratedBatch(createdBatchName);
        setSelectedBatchName(createdBatchName);
        const nextName = buildNextBatchName('BATCH', [...existingNames, createdBatchName]);
        setGenBatch(nextName);
        showToast(`تم بنجاح توليد ${res.count} ملصق (${genHasNfc ? 'NFC + QR' : 'QR فقط'}) في دفعة جديدة (${createdBatchName}) 🎉`);
        await loadAllData();
      }
    } catch (err) {
      alert(err.message || 'تعذر توليد الدفعة');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateActBatch = async (e) => {
    e.preventDefault();
    setIsGeneratingAct(true);
    try {
      const existingActNames = activationCodesList.map((c) => c.batchNumber).filter(Boolean);
      const batchToCreate = (actBatch || '').trim() || buildNextBatchName('ACT-BATCH', existingActNames);
      const res = await api.generateActivationCodesBatch(Number(actQuantity), batchToCreate);
      if (res.success) {
        const createdBatchName = res.batchNumber || batchToCreate;
        setGeneratedActCodes(res.codes);
        setLastGeneratedActBatch(createdBatchName);
        setActBatch(buildNextBatchName('ACT-BATCH', [...existingActNames, createdBatchName]));
        showToast(`تم بنجاح توليد ${res.count} كود تفعيل سري في الدفعة (${createdBatchName}) 🎉`);
        await loadAllData();
      }
    } catch (err) {
      alert(err.message || 'تعذر توليد دفعة كروت التفعيل');
    } finally {
      setIsGeneratingAct(false);
    }
  };


  // Clean Print Studio Handler - Prevents duplication and enforces isolated canvas print
  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('print-studio-active');
      setIsPrinting(false);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);


  // Shipping Slip Handlers
  const handleOpenShippingSlip = (order) => {
    setSelectedOrderForShipping(order);
    setIsShippingSlipOpen(true);
  };

  const handlePrintShippingSlip = () => {
    if (isPrinting) return;
    setIsPrinting(true);
    document.body.classList.add('shipping-slip-active');
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.body.classList.remove('shipping-slip-active');
        setIsPrinting(false);
      }, 1500);
    }, 150);
  };

  const handleCopyShippingDetails = (order) => {
    if (!order) return;
    const itemsText = order.items && order.items.length > 0
      ? order.items.map((it) => `${it.productName || 'منتج'} (x${it.quantity})`).join('، ')
      : 'منتجات متجر ركنة';

    const text = `*بوليصة شحن طلب ركنة - RAKNA*
رقم الطلب: ${order.orderNumber}
العميل: ${order.recipientName}
رقم الهاتف: ${order.phone}
المحافظة: ${order.governorate}
العنوان التفصيلي: ${order.addressDetails}
المبلغ المطلوب تحصيله (COD): ${order.totalPrice} ج.م
المحتويات: ${itemsText}
طريقة الدفع: الدفع عند الاستلام نقداً`;

    navigator.clipboard.writeText(text).then(() => {
      showToast('تم نسخ تفاصيل الشحن بنجاح لرسائل الواتساب أو شركة الشحن! 📋');
    }).catch(() => {
      alert(text);
    });
  };

  const applyLocalPrintState = (context, printed = true) => {
    if (!context) return;
    const printedIdSet = new Set(context.tagIds || []);
    const nowIso = printed ? new Date().toISOString() : null;

    setTags((prev) =>
      prev.map((t) => {
        const matchesId = printedIdSet.has(t.id);
        const matchesBatch = context.markFullBatch && context.batchNumber && t.batchNumber === context.batchNumber;
        if (!matchesId && !matchesBatch) return t;
        return {
          ...t,
          isPrinted: printed,
          printedAt: nowIso,
          printCount: printed ? (t.printCount || 0) + 1 : 0,
        };
      })
    );

    setTagBatches((prev) =>
      prev.map((b) => {
        const isTargetBatch = context.batchNumber && b.batchNumber === context.batchNumber;
        const updatedTags = (b.tags || []).map((t) => {
          const matchesId = printedIdSet.has(t.id);
          const matchesBatch = context.markFullBatch && isTargetBatch;
          if (!matchesId && !matchesBatch) return t;
          return {
            ...t,
            isPrinted: printed,
            printedAt: nowIso,
            printCount: printed ? (t.printCount || 0) + 1 : 0,
          };
        });
        const printedTagsCount = updatedTags.filter((t) => t.isPrinted).length;
        const totalCount = updatedTags.length;
        const batchIsPrinted = isTargetBatch && context.markFullBatch
          ? printed
          : (totalCount > 0 && printedTagsCount === totalCount);

        return {
          ...b,
          tags: updatedTags,
          printedTagsCount,
          unprintedTagsCount: totalCount - printedTagsCount,
          isPrinted: batchIsPrinted,
          printedAt: batchIsPrinted ? (nowIso || b.printedAt) : (printed ? b.printedAt : null),
          printCount: (isTargetBatch && context.markFullBatch && printed) ? (b.printCount || 0) + 1 : b.printCount,
        };
      })
    );
  };

  const handleToggleBatchPrinted = async (batch, targetPrinted) => {
    const context = {
      batchNumber: batch.batchNumber,
      tagIds: (batch.tags || []).map((t) => t.id).filter(Boolean),
      markFullBatch: true,
      printed: targetPrinted,
    };
    applyLocalPrintState(context, targetPrinted);
    try {
      await api.markBatchPrinted(context);
      showToast(targetPrinted ? `تم وضع علامة "تم الطبع" على الدفعة (${batch.batchNumber}) ✅` : `تم إلغاء علامة الطبع عن الدفعة (${batch.batchNumber})`);
      const batchesRes = await api.listBatches().catch(() => null);
      if (batchesRes && batchesRes.batches) setTagBatches(batchesRes.batches);
    } catch (err) {
      showToast('تم التحديث محلياً — تعذر مزامنة حالة الطباعة مع الخادم');
    }
  };

  const toggleBatchTagSelection = (batchNumber, tagId) => {
    setSelectedTagIdsByBatch((prev) => {
      const current = prev[batchNumber] || [];
      const exists = current.includes(tagId);
      return {
        ...prev,
        [batchNumber]: exists ? current.filter((id) => id !== tagId) : [...current, tagId],
      };
    });
  };

  const selectTagsInBatch = (batchNumber, ids) => {
    setSelectedTagIdsByBatch((prev) => ({
      ...prev,
      [batchNumber]: Array.from(new Set(ids)),
    }));
  };

  const handlePrintStudio = async () => {
    if (isPrinting) return;
    setIsPrinting(true);
    document.body.classList.add('print-studio-active');

    if (printStudioType === 'stickers' && printStudioContext) {
      applyLocalPrintState(printStudioContext, true);
      api.markBatchPrinted({ ...printStudioContext, printed: true })
        .then(async () => {
          const batchesRes = await api.listBatches().catch(() => null);
          if (batchesRes && batchesRes.batches) setTagBatches(batchesRes.batches);
        })
        .catch(() => {});
    }

    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.body.classList.remove('print-studio-active');
        setIsPrinting(false);
      }, 1500);
    }, 150);
  };

  const openPrintStudioForStickers = (items, title, subtitle, context = null) => {
    setPrintStudioType('stickers');
    setPrintStudioTitle(title || 'شيت طباعة ملصقات السيارات والـ QR');
    setPrintStudioSubtitle(subtitle || 'جاهزة للقص واللصق على هياكل وزجاج السيارات');
    // Deduplicate items by ID / tagCode to guarantee zero duplicates
    const unique = Array.from(
      new Map((items || []).map((t) => [t.id || t.tagCode, t])).values()
    );
    setPrintStudioItems(unique);
    setPrintStudioContext(
      context || {
        tagIds: unique.map((t) => t.id).filter(Boolean),
        markFullBatch: false,
      }
    );
    const hasHorizontalNfc = unique.some((t) => t.hasNfc !== false);
    setPrintColumns(unique.length === 1 || hasHorizontalNfc ? 2 : 3);
    setIsPrintStudioOpen(true);
  };

  const openPrintStudioForActCards = (items, title, subtitle) => {
    setPrintStudioType('activation_cards');
    setPrintStudioTitle(title || 'شيت طباعة كروت أكواد التفعيل السرية');
    setPrintStudioSubtitle(subtitle || 'تُطبع وتُوضع داخل كرتون العلبة ليستخدمها المشتري');
    // Deduplicate items by ID / code to guarantee zero duplicates
    const unique = Array.from(
      new Map((items || []).map((c) => [c.id || c.code, c])).values()
    );
    setPrintStudioItems(unique);
    setPrintStudioContext(null);
    setPrintColumns(2);
    setIsPrintStudioOpen(true);
  };

  const handleUpdateOrderStatus = async (orderId, newStatus) => {
    try {
      const res = await api.updateOrderStatus(orderId, newStatus);
      if (res.success) {
        showToast('تم تحديث حالة الشحن بنجاح 🚚');
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
        );
        api.getStats().then((sRes) => sRes?.stats && setStats(sRes.stats));
      }
    } catch (err) {
      alert(err.message || 'تعذر تحديث الطلب');
    }
  };

  const handleDeleteOrder = async (orderId, orderNumber) => {
    if (!window.confirm(`هل أنت متأكد من حذف الطلب (${orderNumber}) نهائياً؟`)) {
      return;
    }
    try {
      const res = await api.deleteOrder(orderId);
      if (res.success) {
        showToast(res.message || 'تم حذف الطلب بنجاح 🗑️');
        setOrders((prev) => prev.filter((o) => o.id !== orderId));
        api.getStats().then((sRes) => sRes?.stats && setStats(sRes.stats));
      }
    } catch (err) {
      alert(err.message || 'تعذر حذف الطلب');
    }
  };

  const handleClearAllOrders = async () => {
    if (!window.confirm('هل أنت متأكد من مسح وتصفير إيرادات وطلبات المتجر بالكامل؟ لا يمكن التراجع عن هذا الإجراء.')) {
      return;
    }
    try {
      const res = await api.clearAllOrders();
      if (res.success) {
        showToast('تم تصفير الإيرادات ومسح كافة الطلبات بنجاح 🗑️');
        setOrders([]);
        api.getStats().then((sRes) => sRes?.stats && setStats(sRes.stats));
      }
    } catch (err) {
      alert(err.message || 'تعذر مسح طلبات وإيرادات المتجر');
    }
  };

  const handleToggleUserBlock = async (userId) => {
    try {
      const res = await api.toggleUserBlock(userId);
      if (res.success) {
        showToast(res.message);
        loadAllData();
      }
    } catch (err) {
      alert(err.message || 'تعذر تعديل حالة المستخدم');
    }
  };

  // ------------------- LOGIN VIEW -------------------
  if (!token) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
        <div className="glass-panel gold-glow-border fade-in" style={{ width: '100%', maxWidth: '440px', padding: '36px' }}>
          <div style={{ textAlign: 'center', marginBottom: '28px' }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '74px',
              height: '74px',
              borderRadius: '22px',
              overflow: 'hidden',
              boxShadow: '0 8px 24px rgba(245, 190, 24, 0.25)',
              marginBottom: '16px',
              border: '2px solid rgba(245, 190, 24, 0.4)',
            }}>
              <img src="/rakna_applogo.png" alt="Rakna Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <h1 style={{ fontSize: '1.8rem', fontWeight: 900, color: '#f3f4f6', letterSpacing: '-0.5px' }}>
              ركنة <span style={{ color: '#f5be18' }}>Rakna</span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '6px' }}>
              بوابة الإدارة المركزية والإنتاج الذكي للـ Tags
            </p>
          </div>

          {loginError && (
            <div style={{
              background: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              borderRadius: '10px',
              padding: '12px',
              marginBottom: '20px',
              color: '#f87171',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}>
              <AlertCircle size={18} />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                البريد الإلكتروني للإدارة
              </label>
              <input
                type="email"
                required
                placeholder="أدخل البريد الإلكتروني للإدارة..."
                autoComplete="off"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '10px',
                  color: '#fff',
                  fontFamily: 'var(--font-arabic)',
                  outline: 'none',
                  fontSize: '0.95rem',
                }}
              />
            </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                كلمة المرور
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  placeholder="أدخل كلمة المرور..."
                  autoComplete="new-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '12px 42px 12px 14px',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '10px',
                    color: '#fff',
                    fontFamily: 'var(--font-arabic)',
                    outline: 'none',
                    fontSize: '0.95rem',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword(!showLoginPassword)}
                  style={{
                    position: 'absolute',
                    left: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    padding: 0,
                  }}
                  title={showLoginPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showLoginPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="btn-gold"
              style={{ width: '100%', padding: '13px', fontSize: '1rem' }}
            >
              {loginLoading ? 'جاري التحقق...' : 'تسجيل الدخول إلى النظام'}
            </button>
          </form>

          <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)', textAlign: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              🔒 بيئة مشفرة بنظام Zero-Knowledge مع تدقيق الصلاحيات RBAC
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Filtered Tags
  const filteredTags = tags.filter((t) => {
    const matchesFilter =
      tagFilter === 'ALL' ||
      (tagFilter === 'ACTIVE' && t.status === 'ACTIVE') ||
      (tagFilter === 'UNASSIGNED' && t.status === 'UNASSIGNED') ||
      (tagFilter === 'PAUSED' && t.status === 'PAUSED') ||
      (tagFilter === 'IN_STOCK' && t.status === 'IN_STOCK');
    const matchesSearch =
      !tagSearch ||
      t.tagCode.toLowerCase().includes(tagSearch.toLowerCase()) ||
      (t.activationCode && t.activationCode.toLowerCase().includes(tagSearch.toLowerCase())) ||
      (t.car && `${t.car.brand} ${t.car.model}`.toLowerCase().includes(tagSearch.toLowerCase()));
    return matchesFilter && matchesSearch;
  });

  // Filtered Orders
  const filteredOrders = orders.filter((o) => {
    const matchesStatus = orderFilter === 'ALL' || o.status === orderFilter;
    const matchesGov = govFilter === 'ALL' || o.governorate === govFilter;
    return matchesStatus && matchesGov;
  });

  // Egyptian Governorates list
  const egyptianGovernorates = [
    'القاهرة',
    'الجيزة',
    'الإسكندرية',
    'الدقهلية',
    'البحر الأحمر',
    'البحيرة',
    'الفيوم',
    'الغربية',
    'الإسماعيلية',
    'المنوفية',
    'المنيا',
    'القليوبية',
    'الوادي الجديد',
    'السويس',
    'أسوان',
    'أسيوط',
    'بني سويف',
    'بورسعيد',
    'دمياط',
    'الشرقية',
    'جنوب سيناء',
    'كفر الشيخ',
    'مطروح',
    'الأقصر',
    'قنا',
    'شمال سيناء',
    'سوهـاج',
  ];

  const handleOpenWhatsApp = (msg) => {
    window.open(msg.whatsappWebUrl || msg.whatsappUrl, '_blank');
    api.markWhatsAppSent(msg.id).then(() => {
      setWhatsappMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, status: 'SENT', sentAt: new Date().toISOString() } : m))
      );
      setWhatsappStats((prev) => ({
        ...prev,
        sent: prev.sent + 1,
        queued: Math.max(0, prev.queued - 1),
      }));
      showToast('تم فتح محادثة الواتساب وتحديث الحالة إلى مُرسل ✅');
    }).catch(() => { });
  };

  const handleCopyCode = (code) => {
    navigator.clipboard.writeText(code);
    showToast(`تم نسخ الكود: ${code} 📋`);
  };

  const handleSendCustomWhatsApp = async (e) => {
    e.preventDefault();
    if (!customPhone || !customText) {
      showToast('يرجى إدخال رقم الهاتف ونص الرسالة');
      return;
    }
    setCustomSending(true);
    try {
      const res = await api.sendCustomWhatsApp(customPhone, customText);
      if (res.whatsappWebUrl || res.whatsappUrl) {
        window.open(res.whatsappWebUrl || res.whatsappUrl, '_blank');
        showToast('تم فتح واتساب لإرسال الرسالة بنجاح 🚀');
        setCustomText('');
      }
    } catch (err) {
      showToast(err.message || 'تعذر إرسال رسالة الواتساب');
    } finally {
      setCustomSending(false);
    }
  };

  const handleSaveWaConfig = async (e) => {
    e.preventDefault();
    setIsSavingWaConfig(true);
    try {
      const res = await api.updateWhatsAppConfig(waConfig);
      if (res.success) {
        showToast(res.message || 'تم حفظ وتفعيل إعدادات الواتساب بنجاح ⚡');
        if (res.config) setWaConfig(res.config);
        loadAllData();
      }
    } catch (err) {
      showToast(err.message || 'تعذر حفظ إعدادات الواتساب');
    } finally {
      setIsSavingWaConfig(false);
    }
  };

  const handleSaveOtpTemplate = async (e) => {
    if (e) e.preventDefault();
    if (!otpTemplate.includes('{code}')) {
      alert('تنبيه: يجب أن يحتوي نص الرسالة على المتغير {code} ليتم استبداله تلقائياً بكود التحقق!');
      return;
    }
    setIsSavingTemplate(true);
    try {
      const res = await api.updateWhatsAppConfig({ ...waConfig, otpTemplate });
      if (res.success) {
        setWaConfig((prev) => ({ ...prev, otpTemplate }));
        showToast('تم حفظ نموذج رسالة الـ OTP بنجاح! 💾✨');
      }
    } catch (err) {
      showToast(err.message || 'تعذر حفظ نص الرسالة');
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleResetOtpTemplate = () => {
    if (window.confirm('هل تريد استعادة نموذج رسالة الـ OTP الافتراضي؟')) {
      setOtpTemplate(DEFAULT_OTP_TEMPLATE);
      showToast('تمت استعادة النموذج الافتراضي ↩️');
    }
  };

  const handleInsertCodeTag = () => {
    if (!otpTemplate.includes('{code}')) {
      setOtpTemplate((prev) => prev.trim() + ' {code}');
      showToast('تمت إضافة المتغير {code} بنجاح ✅');
    } else {
      showToast('المتغير {code} مدمج بالفعل في الرسالة ℹ️');
    }
  };

  const handleTestWhatsApp = async (e) => {
    e.preventDefault();
    if (!testOtpPhone || testOtpPhone.length < 8) {
      showToast('يرجى إدخال رقم هاتف صحيح مسبوقاً بكود الدولة');
      return;
    }
    setIsTestingWa(true);
    setTestFeedback(null);
    try {
      const res = await api.testWhatsAppGateway(testOtpPhone);
      setTestFeedback(res);
      if (res.success) {
        showToast('تم إرسال كود الـ OTP التجريبي بنجاح عبر الواتساب! 🚀');
      } else {
        showToast(res.message || 'تعذر إرسال رسالة الاختبار');
      }
      loadAllData();
    } catch (err) {
      setTestFeedback({ success: false, message: err.message });
      showToast(err.message || 'خطأ أثناء اختبار الاتصال');
    } finally {
      setIsTestingWa(false);
    }
  };

  const handleResendWhatsApp = async (msgId) => {
    try {
      const res = await api.resendWhatsApp(msgId);
      if (res.success) {
        showToast('تمت إعادة إرسال الرسالة بنجاح ⚡');
        loadAllData();
      }
    } catch (err) {
      showToast(err.message || 'تعذر إعادة الإرسال');
    }
  };

  const handleLogoutInstance = async () => {
    if (!window.confirm('هل تريد فصل الرقم الحالي ومسح كود QR جديد لربط رقم هاتف آخر؟')) return;
    try {
      await api.logoutWhatsApp();
      showToast('تم تسجيل الخروج بنجاح. جاري طلب رمز QR جديد...');
      setQrImage(null);
      setInstanceState('notAuthorized');
      setTimeout(loadQrAndState, 2000);
    } catch (err) {
      showToast(err.message || 'تعذر تسجيل الخروج');
    }
  };

  const handleRebootInstance = async () => {
    try {
      await api.rebootWhatsApp();
      showToast('جاري إعادة تشغيل النسخة لتحديث الاتصال...');
      setTimeout(loadQrAndState, 3000);
    } catch (err) {
      showToast(err.message || 'تعذر إعادة التشغيل');
    }
  };

  // Support Handlers
  const loadSupportThreads = async (silent = false) => {
    if (!token) return;
    if (!silent) setIsLoadingSupportMsgs(true);
    try {
      const res = await api.getSupportThreads();
      if (res && res.threads) {
        setSupportThreads(res.threads);
        if (!selectedSupportTicket && !selectedSupportUserId && res.threads.length > 0) {
          setSelectedSupportTicket(res.threads[0]);
          setSelectedSupportUserId(res.threads[0].userId);
          loadSupportMessages(res.threads[0].ticketId || res.threads[0].userId, silent);
        } else if (selectedSupportTicket) {
          const updated = res.threads.find(t => t.ticketId === selectedSupportTicket.ticketId);
          if (updated) setSelectedSupportTicket(updated);
        }
      }
    } catch (e) {
      console.error('Error loading support threads:', e);
    } finally {
      if (!silent) setIsLoadingSupportMsgs(false);
    }
  };

  const loadSupportMessages = async (threadId, silent = false) => {
    if (!token || !threadId) return;
    try {
      const res = await api.getSupportThreadMessages(threadId);
      if (res && res.success) {
        setSupportMessages(res.messages || []);
        setSelectedSupportUser(res.user);
        if (res.ticket) {
          setSelectedSupportTicket(prev => prev ? { ...prev, ...res.ticket } : res.ticket);
        }
      }
    } catch (e) {
      console.error('Error loading support messages:', e);
    }
  };

  const handleSelectSupportThread = (thread) => {
    setSelectedSupportTicket(thread);
    setSelectedSupportUserId(thread.userId);
    loadSupportMessages(thread.ticketId || thread.userId);
  };

  const handleCloseSupportThread = async () => {
    const targetId = selectedSupportTicket?.ticketId || selectedSupportUserId;
    if (!targetId) return;

    const isConfirmed = window.confirm(
      'هل أنت متأكد من رغبتك في حل وإغلاق هذه التذكرة؟\n\n' +
      '• ستظل التذكرة محفوظة ومؤرشفة في سجل التذاكر للرجوع إليها في أي وقت.\n' +
      '• تُحدد التذكرة كمحلولة ومغلقة في لوحة التحكم.'
    );
    if (!isConfirmed) return;

    setIsClosingThread(true);
    try {
      const res = await api.closeSupportThread(targetId);
      if (res && res.success) {
        showToast('تم حل وإغلاق التذكرة بنجاح وأرشفتها 🔒');
        setSelectedSupportTicket(prev => prev ? { ...prev, ticketStatus: 'CLOSED', status: 'CLOSED' } : null);
        await loadSupportMessages(targetId, true);
        await loadSupportThreads(true);
      }
    } catch (err) {
      showToast(err.message || 'تعذر إغلاق المحادثة');
    } finally {
      setIsClosingThread(false);
    }
  };

  const handleSendSupportReply = async (e) => {
    if (e) e.preventDefault();
    if (!supportReplyText.trim() || (!selectedSupportTicket && !selectedSupportUserId)) return;

    if (selectedSupportTicket && (selectedSupportTicket.ticketStatus === 'CLOSED' || selectedSupportTicket.status === 'CLOSED')) {
      showToast('⚠️ لا يمكن الإرسال، هذه المحادثة مغلقة ومؤرشفة!');
      return;
    }

    setIsSendingReply(true);
    try {
      const targetId = selectedSupportTicket?.ticketId || selectedSupportUserId;
      const res = await api.replySupportThread(targetId, supportReplyText.trim());
      if (res && res.success) {
        setSupportReplyText('');
        showToast('تم إرسال الرد للعميل وإشعاره بنجاح! 💬✨');
        loadSupportMessages(targetId, true);
        loadSupportThreads(true);
      }
    } catch (err) {
      showToast(err.message || 'تعذر إرسال الرد');
    } finally {
      setIsSendingReply(false);
    }
  };

  // Abuse Reports Handlers
  const loadAbuseReports = async () => {
    if (!token) return;
    try {
      const res = await api.getAbuseReports(abuseFilter);
      if (res && res.reports) {
        setAbuseReports(res.reports);
      }
    } catch (e) {
      console.error('Error loading abuse reports:', e);
    }
  };

  const handleOpenReportDetails = async (reportId) => {
    setIsLoadingReportDetails(true);
    try {
      const res = await api.getReportMessages(reportId);
      if (res && res.success) {
        setActiveReportDetails(res);
      }
    } catch (err) {
      showToast(err.message || 'تعذر جلب تفاصيل المحادثة');
    } finally {
      setIsLoadingReportDetails(false);
    }
  };

  const handleTakeReportAction = async (reportId, action, notes) => {
    setIsActingReport(true);
    try {
      const res = await api.takeReportAction(reportId, action, notes);
      if (res && res.success) {
        showToast(res.message);
        setActiveReportDetails(null);
        loadAbuseReports();
        loadAllData();
      }
    } catch (err) {
      showToast(err.message || 'تعذر تنفيذ الإجراء');
    } finally {
      setIsActingReport(false);
    }
  };

  // Quick Messages Handlers
  const loadQuickMessages = async () => {
    if (!token) return;
    setIsLoadingQuickMessages(true);
    try {
      const res = await api.getQuickMessages();
      if (res) {
        setQuickMessagesList(res.data || res.messages || []);
      }
    } catch (e) {
      console.error('Error loading quick messages:', e);
    } finally {
      setIsLoadingQuickMessages(false);
    }
  };

  const handleOpenAddQuickMsg = () => {
    setEditingQuickMsg(null);
    setQuickForm({
      title: '',
      titleEn: '',
      text: '',
      textEn: '',
      category: 'BLOCKING',
      icon: 'car',
      isActive: true,
      displayOrder: quickMessagesList.length,
    });
    setQuickModalOpen(true);
  };

  const handleOpenEditQuickMsg = (msg) => {
    setEditingQuickMsg(msg);
    setQuickForm({
      title: msg.title || '',
      titleEn: msg.titleEn || '',
      text: msg.text || '',
      textEn: msg.textEn || '',
      category: msg.category || 'GENERAL',
      icon: msg.icon || 'message',
      isActive: msg.isActive !== false,
      displayOrder: msg.displayOrder || 0,
    });
    setQuickModalOpen(true);
  };

  const handleSaveQuickMsg = async (e) => {
    e.preventDefault();
    if (!quickForm.title.trim() || !quickForm.text.trim()) {
      showToast('يرجى ملء عنوان ونص الرسالة بالكامل');
      return;
    }
    setIsSavingQuickMsg(true);
    try {
      if (editingQuickMsg) {
        const res = await api.updateQuickMessage(editingQuickMsg.id, quickForm);
        if (res && res.success) {
          showToast('تم تعديل الرسالة السريعة بنجاح ✨');
          setQuickModalOpen(false);
          loadQuickMessages();
        }
      } else {
        const res = await api.createQuickMessage(quickForm);
        if (res && res.success) {
          showToast('تمت إضافة الرسالة السريعة بنجاح ✨');
          setQuickModalOpen(false);
          loadQuickMessages();
        }
      }
    } catch (err) {
      showToast(err.message || 'فشل حفظ الرسالة السريعة');
    } finally {
      setIsSavingQuickMsg(false);
    }
  };

  const handleToggleQuickMsg = async (id, currentStatus) => {
    try {
      const res = await api.toggleQuickMessage(id, !currentStatus);
      if (res && res.success) {
        showToast(`تم ${!currentStatus ? 'تفعيل' : 'تعطيل'} الرسالة السريعة`);
        setQuickMessagesList((prev) =>
          prev.map((m) => (m.id === id ? { ...m, isActive: !currentStatus } : m))
        );
      }
    } catch (err) {
      showToast(err.message || 'فشل تغيير حالة الرسالة');
    }
  };

  const handleDeleteQuickMsg = async (id, title) => {
    if (!window.confirm(`هل أنت متأكد من حذف الرسالة "${title}"؟ لن يتمكن المستخدمون من اختيارها مجدداً.`)) return;
    try {
      const res = await api.deleteQuickMessage(id);
      if (res && res.success) {
        showToast('تم حذف الرسالة بنجاح 🗑️');
        setQuickMessagesList((prev) => prev.filter((m) => m.id !== id));
      }
    } catch (err) {
      showToast(err.message || 'فشل حذف الرسالة');
    }
  };

  // ──────────────── Store Products Handlers ────────────────
  const loadProducts = async () => {
    if (!token) return;
    setIsLoadingProducts(true);
    try {
      const res = await api.getProducts();
      if (res && res.products) {
        setProductsList(res.products);
      }
    } catch (e) {
      console.error('Error loading products:', e);
    } finally {
      setIsLoadingProducts(false);
    }
  };

  const handleOpenAddProduct = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setEditingProduct(null);
    setProductForm({
      name: '',
      subtitle: '',
      price: 149,
      originalPrice: '',
      discountPercent: '',
      badgeText: '',
      imageAsset: 'assets/images/store/tag_trunk.jpg',
      description: '',
      featuresText: 'شريحة NFC مدمجة فائقة السرعة\nرمز QR محمي بطبقة مضادة للخدش\nمقاوم للماء وحرارة الشمس\nلاصق 3M قوي لا يترك أثر',
      inStock: true,
      sortOrder: (productsList && productsList.length > 0 ? productsList.length + 1 : 1),
    });
    setProductModalOpen(true);
  };

  const handleOpenEditProduct = (prod) => {
    setEditingProduct(prod);
    let featText = '';
    try {
      if (typeof prod.features === 'string') {
        const parsed = JSON.parse(prod.features);
        if (Array.isArray(parsed)) featText = parsed.join('\n');
        else featText = prod.features;
      } else if (Array.isArray(prod.features)) {
        featText = prod.features.join('\n');
      }
    } catch (_) {
      featText = prod.features || '';
    }

    setProductForm({
      name: prod.name || '',
      subtitle: prod.subtitle || '',
      price: prod.price || 0,
      originalPrice: prod.originalPrice || '',
      discountPercent: prod.discountPercent || '',
      badgeText: prod.badgeText || '',
      imageAsset: prod.imageAsset || 'assets/images/store/tag_trunk.jpg',
      description: prod.description || '',
      featuresText: featText,
      inStock: prod.inStock !== false,
      sortOrder: prod.sortOrder || 1,
    });
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!productForm.name || !productForm.price) {
      showToast('يرجى كتابة اسم المنتج وسعر البيع');
      return;
    }

    setIsSavingProduct(true);
    try {
      const featuresArray = productForm.featuresText
        .split('\n')
        .map((f) => f.trim())
        .filter(Boolean);

      const payload = {
        name: productForm.name.trim(),
        subtitle: productForm.subtitle.trim(),
        price: parseFloat(productForm.price) || 0,
        originalPrice: productForm.originalPrice ? parseFloat(productForm.originalPrice) : null,
        discountPercent: productForm.discountPercent ? parseInt(productForm.discountPercent, 10) : null,
        badgeText: productForm.badgeText ? productForm.badgeText.trim() : null,
        imageAsset: productForm.imageAsset.trim(),
        description: productForm.description ? productForm.description.trim() : null,
        features: featuresArray,
        inStock: Boolean(productForm.inStock),
        sortOrder: parseInt(productForm.sortOrder, 10) || 1,
      };

      if (editingProduct) {
        const res = await api.updateProduct(editingProduct.id, payload);
        if (res.success) {
          showToast('تم تحديث بيانات المنتج والعروض بنجاح ✨');
          setProductModalOpen(false);
          loadProducts();
        }
      } else {
        const res = await api.createProduct(payload);
        if (res.success) {
          showToast('تمت إضافة المنتج الجديد للمتجر بنجاح 🛍️');
          setProductModalOpen(false);
          loadProducts();
        }
      }
    } catch (err) {
      showToast(err.message || 'تعذر حفظ بيانات المنتج');
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleToggleProductStock = async (prodId) => {
    try {
      const res = await api.toggleProductStock(prodId);
      if (res.success) {
        showToast(res.message);
        setProductsList((prev) =>
          prev.map((p) => (p.id === prodId ? { ...p, inStock: res.inStock } : p))
        );
      }
    } catch (err) {
      showToast(err.message || 'تعذر تغيير حالة توفر المنتج');
    }
  };

  const handleDeleteProduct = async (prod) => {
    if (!window.confirm(`هل أنت متأكد من رغبتك في حذف المنتج "${prod.name}" نهائياً من المتجر؟`)) {
      return;
    }

    try {
      const res = await api.deleteProduct(prod.id);
      if (res.success) {
        showToast('تم حذف المنتج من المتجر بنجاح 🗑️');
        setProductsList((prev) => prev.filter((p) => p.id !== prod.id));
      }
    } catch (err) {
      showToast(err.message || 'تعذر حذف المنتج');
    }
  };

  // ──────────────── Store Slider Banners Handlers ────────────────
  const loadBanners = async () => {
    if (!token) return;
    setIsLoadingBanners(true);
    try {
      const res = await api.getBanners();
      if (res && res.banners) {
        setBannersList(res.banners);
      }
    } catch (e) {
      console.error('Error loading banners:', e);
    } finally {
      setIsLoadingBanners(false);
    }
  };

  const handleOpenAddBanner = () => {
    setEditingBanner(null);
    setBannerForm({
      image: 'assets/images/store/tag_trunk.jpg',
      title: '',
      location: '',
      subtitle: '',
      badge: '',
      sortOrder: bannersList.length + 1,
      isActive: true,
    });
    setBannerModalOpen(true);
  };

  const handleOpenEditBanner = (b) => {
    setEditingBanner(b);
    setBannerForm({
      image: b.image || 'assets/images/store/tag_trunk.jpg',
      title: b.title || '',
      location: b.location || '',
      subtitle: b.subtitle || '',
      badge: b.badge || '',
      sortOrder: b.sortOrder || 1,
      isActive: b.isActive !== false,
    });
    setBannerModalOpen(true);
  };

  const handleBannerImageFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsUploadingBannerImage(true);
      const res = await api.uploadProductImage(file);
      if (res && res.success && res.url) {
        setBannerForm((prev) => ({ ...prev, image: res.url }));
        showToast('تم رفع صورة السلايدر بنجاح 🖼️✨');
      }
    } catch (err) {
      showToast('فشل رفع الصورة: ' + (err.message || 'خطأ غير معروف'));
    } finally {
      setIsUploadingBannerImage(false);
      e.target.value = '';
    }
  };

  const handleSaveBanner = async (e) => {
    e.preventDefault();
    if (!bannerForm.image || !bannerForm.image.trim()) {
      showToast('يرجى تحديد أو رفع صورة للشريحة');
      return;
    }
    setIsSavingBanner(true);
    try {
      const payload = {
        image: bannerForm.image.trim(),
        title: bannerForm.title.trim() || null,
        location: bannerForm.location.trim() || null,
        subtitle: bannerForm.subtitle.trim() || null,
        badge: bannerForm.badge.trim() || null,
        sortOrder: parseInt(bannerForm.sortOrder, 10) || 1,
        isActive: Boolean(bannerForm.isActive),
      };

      if (editingBanner) {
        const res = await api.updateBanner(editingBanner.id, payload);
        if (res.success) {
          showToast('تم تحديث شريحة السلايدر بنجاح ✨');
          setBannerModalOpen(false);
          loadBanners();
        }
      } else {
        const res = await api.createBanner(payload);
        if (res.success) {
          showToast('تمت إضافة شريحة السلايدر الجديدة بنجاح 🖼️');
          setBannerModalOpen(false);
          loadBanners();
        }
      }
    } catch (err) {
      showToast(err.message || 'تعذر حفظ شريحة السلايدر');
    } finally {
      setIsSavingBanner(false);
    }
  };

  const handleToggleBanner = async (bannerId) => {
    try {
      const res = await api.toggleBanner(bannerId);
      if (res.success) {
        showToast(res.message);
        setBannersList((prev) =>
          prev.map((b) => (b.id === bannerId ? { ...b, isActive: res.isActive } : b))
        );
      }
    } catch (err) {
      showToast(err.message || 'تعذر تغيير حالة الشريحة');
    }
  };

  const handleDeleteBanner = async (b) => {
    if (!window.confirm(`هل أنت متأكد من حذف هذه الشريحة نهائياً من سلايدر المتجر؟`)) {
      return;
    }
    try {
      const res = await api.deleteBanner(b.id);
      if (res.success) {
        showToast('تم حذف شريحة السلايدر بنجاح 🗑️');
        setBannersList((prev) => prev.filter((item) => item.id !== b.id));
      }
    } catch (err) {
      showToast(err.message || 'تعذر حذف شريحة السلايدر');
    }
  };

  const handleSendBroadcast = async (e) => {
    e.preventDefault();
    if (!broadcastForm.title.trim() || !broadcastForm.message.trim()) {
      showToast('يرجى ملء عنوان ونص الإشعار أولاً');
      return;
    }
    setIsSendingBroadcast(true);
    try {
      const res = await api.broadcastNotification(
        broadcastForm.title.trim(),
        broadcastForm.message.trim()
      );
      if (res.success) {
        showToast(res.message || 'تم إرسال الإشعار لجميع المستخدمين بنجاح! 📢✨');
        setBroadcastModalOpen(false);
        setBroadcastForm({ title: '', message: '' });
      } else {
        alert(res.message || 'تعذر إرسال الإشعار');
      }
    } catch (err) {
      alert(err.message || 'حدث خطأ أثناء إرسال الإشعار العام');
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  const totalUnreadSupport = supportThreads.reduce((acc, t) => acc + (t.unreadCount || 0), 0);
  const pendingAbuseCount = abuseReports.filter((r) => r.status === 'PENDING').length;

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-primary)' }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          top: '24px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 9999,
          background: 'rgba(20, 27, 39, 0.95)',
          border: '1px solid var(--gold-primary)',
          color: '#fff',
          padding: '12px 24px',
          borderRadius: '12px',
          boxShadow: 'var(--shadow-gold)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontWeight: 600,
        }} className="fade-in">
          <CheckCircle2 color="#f5be18" size={20} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ──────────────── SIDEBAR ──────────────── */}
      <aside className="no-print" style={{
        width: '260px',
        background: 'var(--bg-surface)',
        borderLeft: '1px solid var(--border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        padding: '24px 16px',
        position: 'sticky',
        top: 0,
        height: '100vh',
      }}>
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '0 8px', marginBottom: '32px' }}>
          <div style={{
            width: '42px',
            height: '42px',
            borderRadius: '12px',
            overflow: 'hidden',
            boxShadow: '0 4px 14px rgba(245, 190, 24, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <img src="/rakna_applogo.png" alt="Rakna Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.2rem', color: '#fff' }}>ركنة Rakna</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--gold-primary)', fontWeight: 600 }}>لوحة الإدارة المركزية</div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
          <button
            onClick={() => setCurrentTab('overview')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'overview' ? 'rgba(245, 190, 24, 0.15)' : 'transparent',
              color: currentTab === 'overview' ? 'var(--gold-primary)' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <LayoutDashboard size={20} />
            <span>لوحة المؤشرات</span>
          </button>

          <button
            onClick={() => setCurrentTab('generator')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'generator' ? 'rgba(245, 190, 24, 0.15)' : 'transparent',
              color: currentTab === 'generator' ? 'var(--gold-primary)' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <QrCode size={20} />
            <span>مولّد الـ Tags والطباعة</span>
          </button>

          <button
            onClick={() => setCurrentTab('batches')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'batches' ? 'rgba(245, 190, 24, 0.15)' : 'transparent',
              color: currentTab === 'batches' ? 'var(--gold-primary)' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <Printer size={20} />
            <span>دفعات الـ Tags (Batches)</span>
            {tagBatches.length > 0 && (
              <span style={{
                marginRight: 'auto',
                background: 'rgba(245, 190, 24, 0.2)',
                color: 'var(--gold-primary)',
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '12px',
              }}>
                {tagBatches.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setCurrentTab('orders')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'orders' ? 'rgba(245, 190, 24, 0.15)' : 'transparent',
              color: currentTab === 'orders' ? 'var(--gold-primary)' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <Package size={20} />
            <span>الطلبات والشحن (COD)</span>
          </button>

          <button
            onClick={() => setCurrentTab('shipping_govs')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              background: currentTab === 'shipping_govs' ? 'rgba(245, 190, 24, 0.15)' : 'transparent',
              color: currentTab === 'shipping_govs' ? 'var(--gold-primary)' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <MapPin size={20} color={currentTab === 'shipping_govs' ? 'var(--gold-primary)' : 'currentColor'} />
            <span>محافظات الشحن والتوصيل</span>
            {governorates.length > 0 && (
              <span style={{
                marginRight: 'auto',
                background: 'rgba(245, 190, 24, 0.2)',
                color: 'var(--gold-primary)',
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '12px',
              }}>
                {governorates.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setCurrentTab('tags')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'tags' ? 'rgba(245, 190, 24, 0.15)' : 'transparent',
              color: currentTab === 'tags' ? 'var(--gold-primary)' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <Layers size={20} />
            <span>دليل الملصقات النشطة</span>
          </button>

          <button
            onClick={() => setCurrentTab('users')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'users' ? 'rgba(245, 190, 24, 0.15)' : 'transparent',
              color: currentTab === 'users' ? 'var(--gold-primary)' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <Users size={20} />
            <span>المستخدمين والمركبات</span>
          </button>

          <button
            onClick={() => setCurrentTab('whatsapp')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'whatsapp' ? 'rgba(37, 211, 102, 0.15)' : 'transparent',
              color: currentTab === 'whatsapp' ? '#25D366' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <MessageSquare size={20} color={currentTab === 'whatsapp' ? '#25D366' : 'currentColor'} />
            <span>بوابة الواتساب والـ OTP</span>
            {whatsappMessages.length > 0 && (
              <span style={{
                marginRight: 'auto',
                background: '#25D366',
                color: '#000',
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '12px',
              }}>
                {whatsappMessages.length}
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setCurrentTab('support');
              loadSupportThreads();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'support' ? 'rgba(56, 189, 248, 0.15)' : 'transparent',
              color: currentTab === 'support' ? '#38bdf8' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <Headphones size={20} color={currentTab === 'support' ? '#38bdf8' : 'currentColor'} />
            <span>خدمة العملاء والدعم الفني</span>
            {totalUnreadSupport > 0 && (
              <span style={{
                marginRight: 'auto',
                background: '#38bdf8',
                color: '#000',
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '12px',
              }}>
                {totalUnreadSupport} جديد
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setCurrentTab('abuse');
              loadAbuseReports();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'abuse' ? 'rgba(239, 68, 68, 0.15)' : 'transparent',
              color: currentTab === 'abuse' ? '#f87171' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <ShieldAlert size={20} color={currentTab === 'abuse' ? '#f87171' : 'currentColor'} />
            <span>بلاغات المحادثات والرقابة</span>
            {pendingAbuseCount > 0 && (
              <span style={{
                marginRight: 'auto',
                background: '#ef4444',
                color: '#fff',
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '12px',
              }}>
                {pendingAbuseCount} بلاغ
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setCurrentTab('quick_messages');
              loadQuickMessages();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'quick_messages' ? 'rgba(245, 190, 24, 0.15)' : 'transparent',
              color: currentTab === 'quick_messages' ? 'var(--gold-primary)' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <MessageCircle size={20} color={currentTab === 'quick_messages' ? 'var(--gold-primary)' : 'currentColor'} />
            <span>أسباب التواصل والرسائل السريعة</span>
            {quickMessagesList.length > 0 && (
              <span style={{
                marginRight: 'auto',
                background: 'rgba(245, 190, 24, 0.2)',
                color: 'var(--gold-primary)',
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '12px',
              }}>
                {quickMessagesList.length}
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setCurrentTab('store');
              loadProducts();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'store' ? 'rgba(245, 190, 24, 0.15)' : 'transparent',
              color: currentTab === 'store' ? 'var(--gold-primary)' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <ShoppingBag size={20} color={currentTab === 'store' ? 'var(--gold-primary)' : 'currentColor'} />
            <span>متجر ركنة والمنتجات</span>
            {productsList.length > 0 && (
              <span style={{
                marginRight: 'auto',
                background: 'rgba(245, 190, 24, 0.2)',
                color: 'var(--gold-primary)',
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '12px',
              }}>
                {productsList.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setCurrentTab('updates_features')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'updates_features' ? 'rgba(245, 190, 24, 0.15)' : 'transparent',
              color: currentTab === 'updates_features' ? 'var(--gold-primary)' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <Sparkles size={20} color={currentTab === 'updates_features' ? 'var(--gold-primary)' : 'currentColor'} />
            <span>التحديثات والخصائص</span>
            {appFeatures.length > 0 && (
              <span style={{
                marginRight: 'auto',
                background: 'rgba(16, 185, 129, 0.18)',
                color: '#34d399',
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '12px',
              }}>
                {appFeatures.filter((f) => f.isEnabled).length}/{appFeatures.length}
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setCurrentTab('error_logs');
              loadErrorLogs();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              border: 'none',
              background: currentTab === 'error_logs' ? 'rgba(239, 68, 68, 0.15)' : 'transparent',
              color: currentTab === 'error_logs' ? '#f87171' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              transition: 'all 0.18s ease',
            }}
          >
            <AlertTriangle size={20} color={currentTab === 'error_logs' ? '#f87171' : 'currentColor'} />
            <span>سجل أخطاء النظام</span>
            {unresolvedErrorCount > 0 && (
              <span style={{
                marginRight: 'auto',
                background: 'rgba(239, 68, 68, 0.25)',
                color: '#ef4444',
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '12px',
              }}>
                {unresolvedErrorCount}
              </span>
            )}
          </button>

          {/* زر إرسال إشعار عام لكافة المستخدمين */}
          <button
            onClick={() => setBroadcastModalOpen(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '12px 14px',
              marginTop: '8px',
              borderRadius: '12px',
              border: '1px solid rgba(245, 190, 24, 0.35)',
              background: 'linear-gradient(135deg, rgba(245, 190, 24, 0.18) 0%, rgba(245, 190, 24, 0.05) 100%)',
              color: 'var(--gold-primary)',
              fontWeight: 800,
              fontSize: '0.92rem',
              cursor: 'pointer',
              textAlign: 'right',
              boxShadow: '0 2px 8px rgba(245, 190, 24, 0.1)',
              transition: 'all 0.2s ease',
            }}
          >
            <Megaphone size={20} color="var(--gold-primary)" />
            <span>إرسال إشعار عام للكل 📢</span>
          </button>
        </nav>

        {/* Admin info & Logout */}
        <div style={{
          padding: '14px',
          background: 'var(--bg-card)',
          borderRadius: '12px',
          border: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div>
            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#fff' }}>{admin?.name || 'مدير النظام'}</div>
            <div style={{ fontSize: '0.72rem', color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span className="pulse-dot" style={{ background: '#10b981' }}></span>
              <span>SUPER_ADMIN</span>
            </div>
          </div>
          <button
            onClick={handleLogout}
            title="تسجيل الخروج"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '6px',
            }}
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      {/* ──────────────── MAIN CONTENT AREA ──────────────── */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Top Header */}
        <header className="no-print" style={{
          height: '70px',
          background: 'rgba(14, 19, 29, 0.85)',
          backdropFilter: 'blur(16px)',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 32px',
          position: 'sticky',
          top: 0,
          zIndex: 50,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fff' }}>
              {currentTab === 'overview' && 'نظرة عامة على النظام'}
              {currentTab === 'generator' && 'توليد دفعات ملصقات الـ Tags والطباعة للمطابع'}
              {currentTab === 'batches' && 'إدارة دفعات الـ Tags والطباعة الفردية والمجمعة'}
              {currentTab === 'orders' && 'سجل طلبات المتجر والشحن بالمحافظات المصرية'}
              {currentTab === 'tags' && 'سجل وفهرس ملصقات الـ Tags'}
              {currentTab === 'users' && 'سجل المستخدمين ومالكي المركبات'}
              {currentTab === 'whatsapp' && 'بوابة الواتساب وصندوق صادر رسائل الـ OTP اللحظية'}
              {currentTab === 'support' && 'مركز خدمة العملاء والدعم الفني المباشر'}
              {currentTab === 'abuse' && 'إشراف ومراقبة البلاغات والمحادثات المسيئة'}
              {currentTab === 'quick_messages' && 'إدارة أسباب التواصل والرسائل السريعة للمُبلّغين'}
              {currentTab === 'store' && 'إدارة متجر ركنة والمنتجات والعروض'}
              {currentTab === 'shipping_govs' && 'إدارة محافظات التوصيل وأسعار الشحن ومدد التسليم'}
              {currentTab === 'updates_features' && 'إدارة تحديثات التطبيق وتفعيل الخصائص عن بُعد (Updates & Features)'}
              {currentTab === 'error_logs' && 'مركز مراقبة وتتبع أخطاء النظام (System Error Tracking)'}
            </h2>
            <span className="badge badge-active">
              <span className="pulse-dot" style={{ background: '#10b981' }}></span>
              {typeof window !== 'undefined' && window.location.hostname !== 'localhost' ? 'الخادم السحابي متصل (api.rakna.tech)' : 'الخادم المحلي متصل (Port 5000)'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button
              onClick={() => handleDownloadBackup('db')}
              disabled={isDownloadingBackup}
              title="تحميل نسخة احتياطية كاملة من قاعدة بيانات السيرفر بصيغة SQLite (.db)"
              className="btn-ghost"
              style={{
                fontSize: '0.85rem',
                borderColor: 'rgba(16, 185, 129, 0.35)',
                color: '#34d399',
              }}
            >
              <Database size={16} />
              <span>{isDownloadingBackup ? 'جاري التجهيز...' : 'نسخة احتياطية (.db)'}</span>
            </button>
            <button
              onClick={() => handleDownloadBackup('json')}
              disabled={isDownloadingBackup}
              title="تصدير جميع الجداول بصيغة JSON"
              className="btn-ghost"
              style={{ fontSize: '0.82rem' }}
            >
              <Download size={15} />
              <span>JSON</span>
            </button>
            <button
              onClick={loadAllData}
              disabled={isLoading}
              className="btn-ghost"
              style={{ fontSize: '0.85rem' }}
            >
              <RefreshCw size={16} className={isLoading ? 'spin-icon' : ''} />
              <span>تحديث البيانات</span>
            </button>
          </div>
        </header>

        {/* Page Content Body */}
        <div style={{ padding: '32px', flex: 1 }}>
          {/* ════════════════ TAB 1: OVERVIEW ════════════════ */}
          {currentTab === 'overview' && (
            <div className="fade-in">
              {/* 4 KPI Hero Cards */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: '20px',
                marginBottom: '32px',
              }}>
                {/* Cars Card */}
                <div className="glass-panel" style={{ padding: '24px', borderTop: '3px solid #38bdf8' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>إجمالي السيارات</div>
                      <div style={{ fontSize: '2.1rem', fontWeight: 900, color: '#fff', marginTop: '6px' }} className="number-latin">
                        {stats?.cars.total ?? 0}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#38bdf8', marginTop: '4px' }}>
                        {stats?.cars.active ?? 0} سيارة مفعلة بـ Tag
                      </div>
                    </div>
                    <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(56, 189, 248, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Car size={26} color="#38bdf8" />
                    </div>
                  </div>
                </div>

                {/* Tags Card */}
                <div className="glass-panel" style={{ padding: '24px', borderTop: '3px solid var(--gold-primary)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>ملصقات الـ Tags النشطة</div>
                      <div style={{ fontSize: '2.1rem', fontWeight: 900, color: 'var(--gold-primary)', marginTop: '6px' }} className="number-latin">
                        {stats?.tags.active ?? 0}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        من إجمالي {stats?.tags.total ?? 0} ملصق مولّد
                      </div>
                    </div>
                    <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(245, 190, 24, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <QrCode size={26} color="#f5be18" />
                    </div>
                  </div>
                </div>

                {/* Store Revenue Card */}
                <div className="glass-panel" style={{ padding: '24px', borderTop: '3px solid #10b981' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>إيرادات المتجر (ج.م)</span>
                        <button
                          onClick={handleClearAllOrders}
                          title="مسح وتصفير الإيرادات"
                          style={{
                            background: 'rgba(239, 68, 68, 0.12)',
                            color: '#ef4444',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: '6px',
                            padding: '2px 8px',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <Trash2 size={12} />
                          تصفير
                        </button>
                      </div>
                      <div style={{ fontSize: '2.1rem', fontWeight: 900, color: '#34d399', marginTop: '6px' }} className="number-latin">
                        {orders.length > 0
                          ? `${orders.filter((o) => o.status !== 'CANCELLED').reduce((sum, o) => sum + (parseFloat(o.totalPrice) || 0), 0)} EGP`
                          : (stats?.orders?.totalRevenue ? `${stats.orders.totalRevenue} EGP` : '0 EGP')}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        {orders.length > 0
                          ? `${orders.filter((o) => o.status !== 'CANCELLED').length} طلبات شحن COD (باستثناء الملغي)`
                          : `${stats?.orders?.total ?? 0} طلبات شحن COD`}
                      </div>
                    </div>
                    <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <TrendingUp size={26} color="#10b981" />
                    </div>
                  </div>
                </div>

                {/* Scans & Security Card */}
                <div className="glass-panel" style={{ padding: '24px', borderTop: '3px solid #f59e0b' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>معدل المسح والحماية</div>
                      <div style={{ fontSize: '2.1rem', fontWeight: 900, color: '#fbbf24', marginTop: '6px' }} className="number-latin">
                        {stats?.scans.total ?? 0}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#10b981', marginTop: '4px' }}>
                        🛡️ Zero-Knowledge آمن بنسبة 100%
                      </div>
                    </div>
                    <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <ShieldCheck size={26} color="#f59e0b" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Actions & Shortcut Banner */}
              <div className="glass-panel gold-glow-border" style={{
                padding: '24px',
                marginBottom: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '16px',
              }}>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff' }}>توليد دفعة جديدة من ملصقات الـ Tags الذكية</h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginTop: '4px' }}>
                    يمكنك توليد حتى 100 ملصق فورياً بتشفير عالي ورموز QR متجهة جاهزة للطباعة بالمطابع.
                  </p>
                </div>
                <button
                  onClick={() => setCurrentTab('generator')}
                  className="btn-gold"
                  style={{ padding: '12px 24px', fontSize: '0.95rem' }}
                >
                  <PlusCircle size={18} />
                  <span>بدء توليد دفعة جديدة</span>
                </button>
              </div>

              {/* Recent Orders Overview */}
              <div className="glass-panel" style={{ padding: '24px', marginBottom: '32px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#fff' }}>أحدث طلبات المتجر للتوصيل (COD)</h3>
                  <button onClick={() => setCurrentTab('orders')} className="btn-ghost" style={{ fontSize: '0.8rem' }}>
                    <span>عرض كافة الطلبات</span>
                    <ChevronRight size={16} />
                  </button>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                        <th style={{ padding: '12px' }}>رقم الطلب</th>
                        <th style={{ padding: '12px' }}>اسم المستلم</th>
                        <th style={{ padding: '12px' }}>المحافظة</th>
                        <th style={{ padding: '12px' }}>المبلغ</th>
                        <th style={{ padding: '12px' }}>طريقة الدفع</th>
                        <th style={{ padding: '12px' }}>الحالة</th>
                        <th style={{ padding: '12px' }}>الإجراء</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.slice(0, 5).map((order) => (
                        <tr key={order.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: '0.88rem' }}>
                          <td style={{ padding: '14px 12px' }} className="tag-code">{order.orderNumber}</td>
                          <td style={{ padding: '14px 12px', fontWeight: 600 }}>{order.recipientName}</td>
                          <td style={{ padding: '14px 12px' }}>{order.governorate}</td>
                          <td style={{ padding: '14px 12px', fontWeight: 700, color: 'var(--gold-primary)' }} className="number-latin">
                            {order.totalPrice} ج.م
                          </td>
                          <td style={{ padding: '14px 12px' }}>
                            <span style={{ fontSize: '0.78rem', background: 'rgba(255,255,255,0.06)', padding: '3px 8px', borderRadius: '6px' }}>
                              الدفع عند الاستلام
                            </span>
                          </td>
                          <td style={{ padding: '14px 12px' }}>
                            {order.status === 'SHIPPED' && <span className="badge badge-instock">جاري الشحن 🚚</span>}
                            {order.status === 'PENDING' && <span className="badge badge-paused">قيد المراجعة ⏳</span>}
                            {order.status === 'PROCESSING' && <span className="badge badge-paused">جاري التجهيز 📦</span>}
                            {order.status === 'DELIVERED' && <span className="badge badge-active">تم التسليم ✅</span>}
                            {order.status === 'CANCELLED' && <span className="badge badge-blocked">ملغي ❌</span>}
                          </td>
                          <td style={{ padding: '14px 12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <select
                                value={order.status}
                                onChange={(e) => handleUpdateOrderStatus(order.id, e.target.value)}
                                style={{
                                  background: 'var(--bg-input)',
                                  color: '#fff',
                                  border: '1px solid var(--border-subtle)',
                                  padding: '6px 10px',
                                  borderRadius: '8px',
                                  fontFamily: 'var(--font-arabic)',
                                  fontSize: '0.8rem',
                                }}
                              >
                                <option value="PENDING">قيد المراجعة</option>
                                <option value="PROCESSING">جاري التجهيز</option>
                                <option value="SHIPPED">تم الشحن</option>
                                <option value="DELIVERED">تم التسليم</option>
                                <option value="CANCELLED">إلغاء الطلب</option>
                              </select>
                              {order.status === 'CANCELLED' && (
                                <button
                                  onClick={() => handleDeleteOrder(order.id, order.orderNumber)}
                                  title="حذف الطلب نهائياً من قاعدة البيانات"
                                  style={{
                                    background: 'rgba(239, 68, 68, 0.15)',
                                    border: '1px solid #ef4444',
                                    color: '#ef4444',
                                    borderRadius: '8px',
                                    padding: '5px 10px',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    fontSize: '0.78rem',
                                    fontWeight: 700,
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  <Trash2 size={13} />
                                  حذف
                                </button>
                              )}
                            </div>
                          </td>
                          <td style={{ padding: '16px 12px', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleOpenShippingSlip(order)}
                              className="btn-gold"
                              style={{
                                padding: '7px 12px',
                                fontSize: '0.8rem',
                                fontWeight: 800,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                whiteSpace: 'nowrap',
                              }}
                              title="طباعة بوليصة شحن وتفاصيل العميل"
                            >
                              <Printer size={15} />
                              <span>طباعة الشحن</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ════════════════ TAB 2: SEPARATED GENERATOR & PRINT STUDIO ════════════════ */}
          {currentTab === 'generator' && (
            <div className="fade-in">
              {/* Generator Sub-Tabs Switcher */}
              <div className="no-print" style={{
                display: 'flex',
                gap: '12px',
                marginBottom: '28px',
                borderBottom: '1px solid var(--border-subtle)',
                paddingBottom: '14px',
                flexWrap: 'wrap',
              }}>
                <button
                  type="button"
                  onClick={() => setGenSubTab('stickers')}
                  className={genSubTab === 'stickers' ? 'btn-gold' : 'btn-ghost'}
                  style={{ fontSize: '0.92rem', padding: '10px 18px', gap: '8px' }}
                >
                  <QrCode size={18} />
                  <span>🏷️ توليد وطباعة ملصقات الـ Tags (QR Codes) للمطابع</span>
                </button>

                <button
                  type="button"
                  onClick={() => setGenSubTab('activation_cards')}
                  className={genSubTab === 'activation_cards' ? 'btn-gold' : 'btn-ghost'}
                  style={{ fontSize: '0.92rem', padding: '10px 18px', gap: '8px' }}
                >
                  <Key size={18} />
                  <span>🔐 توليد وطباعة كروت أكواد التفعيل (Activation Cards) للعلبة</span>
                </button>
              </div>

              {/* ──────────────── SUB-TAB 1: VEHICLE STICKERS (TAGS) ──────────────── */}
              {genSubTab === 'stickers' && (
                <div>
                  <div className="glass-panel" style={{ padding: '28px', marginBottom: '32px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexWrap: 'wrap', gap: '12px' }}>
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <QrCode size={22} color="var(--gold-primary)" />
                        توليد دفعة ملصقات سيارات جديدة (QR Codes للمطابع)
                      </h3>
                      <span style={{ fontSize: '0.78rem', background: 'rgba(245, 190, 24, 0.12)', color: 'var(--gold-primary)', padding: '4px 10px', borderRadius: '12px', border: '1px solid rgba(245, 190, 24, 0.3)' }}>
                        شيتات طباعة ملصقات السيارات
                      </span>
                    </div>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '24px' }}>
                      توليد ملصقات الـ QR المشفرة وشريحة NFC المخصصة للصق على زجاج وشنط السيارات. الأكواد سرية ولا يُطبع عليها كود التفعيل لحمايتها من السرقة في الشارع.
                    </p>

                    <form onSubmit={handleGenerateBatch} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px', alignItems: 'end' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                          نوع الملصق (Tag Type)
                        </label>
                        <select
                          value={genType}
                          onChange={(e) => setGenType(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            fontFamily: 'var(--font-arabic)',
                          }}
                        >
                          <option value="TRUNK_BADGE">ملصق شنطة السيارة المدرع (Trunk Badge)</option>
                          <option value="NANO_GLASS">ملصق الزجاج الشفاف (Nano Glass Tag)</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                          الكمية المطلوبة
                        </label>
                        <select
                          value={genQuantity}
                          onChange={(e) => setGenQuantity(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            fontFamily: 'var(--font-arabic)',
                          }}
                        >
                          <option value={5}>5 ملصقات تجريبية</option>
                          <option value={10}>10 ملصقات</option>
                          <option value={25}>25 ملصق</option>
                          <option value={50}>50 ملصق (شيت مطبعة كامل)</option>
                          <option value={100}>100 ملصق</option>
                        </select>
                      </div>

                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', gap: '8px' }}>
                          <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            رقم دفعة الإنتاج (Batch No.)
                          </label>
                          <button
                            type="button"
                            onClick={() => setGenBatch(buildNextBatchName('BATCH', tagBatches.map((b) => b.batchNumber)))}
                            style={{
                              background: 'rgba(245, 190, 24, 0.12)',
                              color: 'var(--gold-primary)',
                              border: '1px solid rgba(245, 190, 24, 0.3)',
                              borderRadius: '6px',
                              padding: '2px 8px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            ✨ اسم جديد تلقائي
                          </button>
                        </div>
                        <input
                          type="text"
                          required
                          value={genBatch}
                          onChange={(e) => setGenBatch(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            fontFamily: 'var(--font-mono)',
                            direction: 'ltr',
                          }}
                        />
                        {tagBatches.some((b) => (b.batchNumber || '').toUpperCase() === (genBatch || '').trim().toUpperCase()) && (
                          <div style={{ fontSize: '0.72rem', color: '#fbbf24', marginTop: '5px' }}>
                            ⚠️ اسم الدفعة مستخدم مسبقاً — اضغط "اسم جديد تلقائي" لإنشاء دفعة منفصلة.
                          </div>
                        )}
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                          تقنية المنتج (التوليد)
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => setGenHasNfc(true)}
                            style={{
                              padding: '11px 10px',
                              borderRadius: '10px',
                              border: genHasNfc ? '1.5px solid #a78bfa' : '1px solid var(--border-subtle)',
                              background: genHasNfc ? 'rgba(139, 92, 246, 0.18)' : 'var(--bg-input)',
                              color: genHasNfc ? '#ddd6fe' : 'var(--text-secondary)',
                              fontWeight: 800,
                              fontSize: '0.82rem',
                              cursor: 'pointer',
                              fontFamily: 'var(--font-arabic)',
                            }}
                          >
                            📡 NFC + QR
                          </button>
                          <button
                            type="button"
                            onClick={() => setGenHasNfc(false)}
                            style={{
                              padding: '11px 10px',
                              borderRadius: '10px',
                              border: !genHasNfc ? '1.5px solid #22d3ee' : '1px solid var(--border-subtle)',
                              background: !genHasNfc ? 'rgba(6, 182, 212, 0.18)' : 'var(--bg-input)',
                              color: !genHasNfc ? '#cffafe' : 'var(--text-secondary)',
                              fontWeight: 800,
                              fontSize: '0.82rem',
                              cursor: 'pointer',
                              fontFamily: 'var(--font-arabic)',
                            }}
                          >
                            📷 QR فقط
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isGenerating}
                        className="btn-gold"
                        style={{ height: '48px', fontSize: '0.92rem' }}
                      >
                        <QrCode size={18} />
                        <span>
                          {isGenerating
                            ? 'جاري التوليد...'
                            : genHasNfc
                              ? 'توليد ملصقات NFC + QR الآن'
                              : 'توليد ملصقات QR فقط الآن'}
                        </span>
                      </button>
                    </form>
                  </div>

                  {/* Generated Result Preview & Print Action */}
                  {generatedTags.length > 0 && (
                    <div className="glass-panel no-print" style={{ padding: '28px', marginBottom: '32px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
                        <div>
                          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff' }}>
                            الدفعة المولدة حديثاً: {lastGeneratedBatch || genBatch} ({generatedTags.length} ملصق)
                          </h3>
                          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                            رموز QR عالية الدقة المتجهة جاهزة للتصدير والطباعة.
                          </p>
                        </div>

                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => openPrintStudioForStickers(
                              generatedTags,
                              `دفعة ملصقات: ${lastGeneratedBatch || genBatch}`,
                              'جاهزة للطباعة على ورق الملصقات للمطابع',
                              {
                                batchNumber: lastGeneratedBatch || genBatch,
                                tagIds: generatedTags.map((t) => t.id).filter(Boolean),
                                markFullBatch: true,
                              }
                            )}
                            className="btn-gold"
                            style={{ fontSize: '0.88rem', gap: '8px' }}
                          >
                            <Printer size={16} />
                            <span>طباعة الدفعة الآن ({generatedTags.length})</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBatchName(lastGeneratedBatch || genBatch);
                              setCurrentTab('batches');
                            }}
                            className="btn-ghost"
                            style={{ fontSize: '0.86rem', gap: '8px' }}
                          >
                            <Layers size={16} />
                            <span>إدارة في شاشة الدفعات</span>
                          </button>
                        </div>
                      </div>

                      {/* QR Grid Cards Preview */}
                      <div className="print-sheet-grid cols-3">
                        {generatedTags.map((t) => (
                          <div key={t.id} className="print-tag-card">
                            <div style={{ marginBottom: '10px' }}>
                              <StickerTemplateVisual tag={t} maxHeight="190px" />
                            </div>
                            <div style={{ fontWeight: 800, fontSize: '1.1rem', color: '#fff' }} className="tag-code">
                              {t.tagCode}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                              {t.tagType === 'TRUNK_BADGE' ? 'ملصق شنطة مدرع' : 'ملصق زجاج نانو'}
                            </div>
                            <div style={{ marginTop: '6px' }}>
                              {t.hasNfc === false ? (
                                <span style={{ fontSize: '0.66rem', background: 'rgba(6, 182, 212, 0.16)', color: '#22d3ee', border: '1px solid rgba(6, 182, 212, 0.35)', padding: '2px 8px', borderRadius: '6px', fontWeight: 800 }}>
                                  📷 QR فقط (بدون NFC)
                                </span>
                              ) : (
                                <span style={{ fontSize: '0.66rem', background: 'rgba(139, 92, 246, 0.16)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.35)', padding: '2px 8px', borderRadius: '6px', fontWeight: 800 }}>
                                  📡 NFC + QR
                                </span>
                              )}
                            </div>
                            {t.hasNfc !== false && (
                              <div
                                style={{ fontSize: '0.62rem', color: '#9ca3af', fontFamily: 'var(--font-mono)', marginTop: '6px', cursor: 'pointer', wordBreak: 'break-all', lineHeight: 1.35 }}
                                title={t.secretToken ? `اضغط لنسخ رابط NFC بالكامل: https://rakna.tech/t/${t.secretToken}` : ''}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (t.secretToken) {
                                    const fullUrl = `https://rakna.tech/t/${t.secretToken}`;
                                    navigator.clipboard.writeText(fullUrl);
                                    alert(`تم نسخ رابط NFC الكامل:\n${fullUrl}`);
                                  }
                                }}
                              >
                                {t.secretToken ? `https://rakna.tech/t/${t.secretToken}` : ''} 📋
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* IN-STOCK QR PRINT SECTION */}
                  {(() => {
                    const inStockTags = tags.filter((t) => t.status === 'IN_STOCK');
                    return (
                      <div className="glass-panel no-print" style={{ padding: '28px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '14px' }}>
                          <div>
                            <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <Package size={22} color="var(--gold-primary)" />
                              المخزون الجاهز للطباعة — IN STOCK
                            </h3>
                            <p style={{ color: 'var(--text-secondary)', fontSize: '0.87rem', marginTop: '6px' }}>
                              الملصقات التالية ({inStockTags.length} ملصق) موجودة في المخزن ولم تُسلَّم بعد — جاهزة للطباعة والقص.
                            </p>
                          </div>
                          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              onClick={() => setCurrentTab('batches')}
                              className="btn-ghost"
                              style={{ fontSize: '0.86rem', borderColor: 'rgba(245, 190, 24, 0.35)', color: 'var(--gold-primary)' }}
                            >
                              <Layers size={15} />
                              <span>شاشة الدفعات المنفصلة ({tagBatches.length})</span>
                            </button>
                            {inStockTags.length > 0 && (
                              <button
                                type="button"
                                onClick={() => openPrintStudioForStickers(inStockTags, 'مخزون ملصقات السيارات الجاهز للطباعة', 'ملصقات المخزن IN STOCK')}
                                className="btn-gold"
                                style={{ fontSize: '0.88rem', gap: '8px' }}
                              >
                                <Printer size={16} />
                                <span>محرر طباعة المخزون ({inStockTags.length})</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => { setTagFilter('IN_STOCK'); setCurrentTab('tags'); }}
                              className="btn-ghost"
                              style={{ fontSize: '0.85rem' }}
                            >
                              <Eye size={15} />
                              <span>عرض في جدول دليل الملصقات</span>
                            </button>
                          </div>
                        </div>

                        {inStockTags.length === 0 ? (
                          <div style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--text-muted)' }}>
                            <Package size={48} style={{ opacity: 0.3, marginBottom: '16px' }} />
                            <p style={{ fontSize: '1rem' }}>لا توجد ملصقات في المخزن حالياً.</p>
                            <p style={{ fontSize: '0.85rem', marginTop: '8px' }}>قم بتوليد دفعة جديدة من النموذج أعلاه.</p>
                          </div>
                        ) : (
                          <div className="print-sheet-grid cols-3">
                            {inStockTags.map((t) => (
                              <div key={t.id} className="print-tag-card">
                                <div style={{
                                  position: 'absolute',
                                  top: '10px',
                                  left: '10px',
                                  background: 'rgba(34,197,94,0.15)',
                                  border: '1px solid rgba(34,197,94,0.4)',
                                  color: '#4ade80',
                                  fontSize: '0.6rem',
                                  fontWeight: 800,
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  letterSpacing: '0.5px',
                                }}>
                                  IN STOCK
                                </div>
                                <div style={{ marginTop: '22px', marginBottom: '10px' }}>
                                  <StickerTemplateVisual tag={t} maxHeight="190px" />
                                </div>
                                <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#fff' }} className="tag-code">
                                  {t.tagCode}
                                </div>
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                  {t.tagType === 'TRUNK_BADGE' ? 'ملصق شنطة مدرع' : 'ملصق زجاج نانو'}
                                </div>
                                <div style={{ marginTop: '5px' }}>
                                  {t.hasNfc === false ? (
                                    <span style={{ fontSize: '0.64rem', background: 'rgba(6, 182, 212, 0.16)', color: '#22d3ee', border: '1px solid rgba(6, 182, 212, 0.35)', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>
                                      📷 QR فقط
                                    </span>
                                  ) : (
                                    <span style={{ fontSize: '0.64rem', background: 'rgba(139, 92, 246, 0.16)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.35)', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>
                                      📡 NFC + QR
                                    </span>
                                  )}
                                </div>
                                {t.hasNfc !== false && (
                                  <div
                                    style={{ fontSize: '0.60rem', color: '#9ca3af', fontFamily: 'var(--font-mono)', marginTop: '6px', cursor: 'pointer', wordBreak: 'break-all', lineHeight: 1.35 }}
                                    title={t.secretToken ? `اضغط لنسخ رابط NFC بالكامل: https://rakna.tech/t/${t.secretToken}` : ''}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (t.secretToken) {
                                        const fullUrl = `https://rakna.tech/t/${t.secretToken}`;
                                        navigator.clipboard.writeText(fullUrl);
                                        alert(`تم نسخ رابط NFC الكامل:\n${fullUrl}`);
                                      }
                                    }}
                                  >
                                    {t.secretToken ? `https://rakna.tech/t/${t.secretToken}` : ''} 📋
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* ──────────────── SUB-TAB 2: ACTIVATION CODES (PACKAGE CARDS) ──────────────── */}
              {genSubTab === 'activation_cards' && (
                <div>
                  <div className="glass-panel" style={{ padding: '28px', marginBottom: '32px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexWrap: 'wrap', gap: '12px' }}>
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Key size={22} color="var(--gold-primary)" />
                        توليد دفعة كروت أكواد التفعيل (Secret Activation Cards)
                      </h3>
                      <span style={{ fontSize: '0.78rem', background: 'rgba(56, 189, 248, 0.12)', color: '#38bdf8', padding: '4px 10px', borderRadius: '12px', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
                        كروت التعليب داخل العلبة
                      </span>
                    </div>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '24px' }}>
                      قسم مستقل تماماً لتوليد كروت التفعيل المطبوعة التي توضع سرياً داخل علبة المنتج. يستخدمها المشتري عند فتح التطبيق لربط الملصق بسيارته وحرق الكود فورياً.
                    </p>

                    <form onSubmit={handleGenerateActBatch} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px', alignItems: 'end' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                          عدد كروت التفعيل المطلوبة
                        </label>
                        <select
                          value={actQuantity}
                          onChange={(e) => setActQuantity(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            fontFamily: 'var(--font-arabic)',
                          }}
                        >
                          <option value={10}>10 كروت تفعيل</option>
                          <option value={25}>25 كرت تفعيل</option>
                          <option value={50}>50 كرت (دفعة تعليب كاملة)</option>
                          <option value={100}>100 كرت تفعيل</option>
                          <option value={200}>200 كرت تفعيل</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                          رقم دفعة الكروت (Batch No.)
                        </label>
                        <input
                          type="text"
                          required
                          value={actBatch}
                          onChange={(e) => setActBatch(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            fontFamily: 'var(--font-mono)',
                            direction: 'ltr',
                          }}
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isGeneratingAct}
                        className="btn-gold"
                        style={{ height: '48px', fontSize: '0.95rem' }}
                      >
                        <Key size={18} />
                        <span>{isGeneratingAct ? 'جاري التوليد...' : 'توليد كروت التفعيل الآن'}</span>
                      </button>
                    </form>
                  </div>

                  {/* Generated Activation Cards Preview */}
                  {generatedActCodes.length > 0 && (
                    <div className="glass-panel" style={{ padding: '28px', marginBottom: '32px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
                        <div>
                          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff' }}>
                            كروت التفعيل المولدة حديثاً: {lastGeneratedActBatch || actBatch} ({generatedActCodes.length} كرت)
                          </h3>
                          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                            كروت جاهزة للطباعة على ورق كوشيه مقوى لقصها ووضعها داخل علبة المنتج.
                          </p>
                        </div>

                        <div style={{ display: 'flex', gap: '10px' }}>
                          <button
                            type="button"
                            onClick={() => openPrintStudioForActCards(generatedActCodes, `دفعة كروت التفعيل: ${lastGeneratedActBatch || actBatch}`, 'كروت التفعيل السرية داخل العلبة')}
                            className="btn-gold"
                            style={{ fontSize: '0.88rem', gap: '8px' }}
                          >
                            <Printer size={16} />
                            <span>فتح محرر طباعة الكروت ({generatedActCodes.length})</span>
                          </button>
                        </div>
                      </div>

                      {/* Cards Grid Preview */}
                      <div className="print-sheet-grid cols-2">
                        {generatedActCodes.map((c) => (
                          <div key={c.id || c.code} className="print-activation-card">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e5e7eb', paddingBottom: '8px', marginBottom: '12px' }}>
                              <span style={{ fontWeight: 900, color: '#111827', fontSize: '0.95rem' }}>🚗 ركنة RAKNA</span>
                              <span style={{ fontSize: '0.72rem', background: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>
                                كرت تفعيل سري
                              </span>
                            </div>
                            <div style={{ fontSize: '0.8rem', color: '#4b5563', marginBottom: '6px' }}>
                              كود التفعيل السري المخصص للسيارة:
                            </div>
                            <div className="act-code-box" style={{
                              background: '#f8fafc',
                              border: '2px dashed #0284c7',
                              color: '#0f172a',
                              fontFamily: 'var(--font-mono)',
                              fontSize: '1.4rem',
                              fontWeight: 900,
                              letterSpacing: '2px',
                              padding: '10px',
                              borderRadius: '8px',
                              margin: '10px 0',
                            }}>
                              {c.code}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: '#6b7280', lineHeight: '1.5', marginTop: '10px' }}>
                              1. امسح رمز الـ QR على ملصق سيارتك.<br />
                              2. ادخل هذا الكود داخل تطبيق ركنة لتفعيل الحماية فورياً.
                            </div>
                            <div style={{ fontSize: '0.65rem', color: '#9ca3af', marginTop: '8px', borderTop: '1px solid #f3f4f6', paddingTop: '6px' }}>
                              الدفعة: {c.batchNumber || actBatch} • صالح للاستخدام مرة واحدة
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Registered Activation Codes Inventory */}
                  {(() => {
                    let list = activationCodesList;
                    if (actFilter === 'FRESH') list = list.filter((c) => !c.isRedeemed);
                    if (actFilter === 'REDEEMED') list = list.filter((c) => c.isRedeemed);
                    if (actSearch.trim()) {
                      list = list.filter((c) => c.code.toLowerCase().includes(actSearch.trim().toLowerCase()));
                    }
                    const freshCount = activationCodesList.filter((c) => !c.isRedeemed).length;

                    return (
                      <div className="glass-panel" style={{ padding: '28px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '14px' }}>
                          <div>
                            <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <Package size={22} color="var(--gold-primary)" />
                              سجل كروت التفعيل بالمخزن ({activationCodesList.length})
                            </h3>
                            <p style={{ color: 'var(--text-secondary)', fontSize: '0.87rem', marginTop: '4px' }}>
                              لديك ({freshCount}) كرت تفعيل جاهز للتعليب غير مستخدم حالياً.
                            </p>
                          </div>

                          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            {freshCount > 0 && (
                              <button
                                type="button"
                                onClick={() => openPrintStudioForActCards(activationCodesList.filter((c) => !c.isRedeemed), 'كروت التفعيل الجاهزة للتعليب', 'كروت غير مستخدمة بالمخزن')}
                                className="btn-gold"
                                style={{ fontSize: '0.88rem', gap: '8px' }}
                              >
                                <Printer size={16} />
                                <span>طباعة الكروت الجاهزة للتعليب ({freshCount})</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Search and Filter Bar */}
                        <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            placeholder="بحث بكود التفعيل (مثل ACT-...)"
                            value={actSearch}
                            onChange={(e) => setActSearch(e.target.value)}
                            style={{
                              padding: '8px 14px',
                              background: 'var(--bg-input)',
                              color: '#fff',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              fontSize: '0.85rem',
                              minWidth: '220px',
                            }}
                          />
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => setActFilter('ALL')}
                              className={actFilter === 'ALL' ? 'btn-gold' : 'btn-ghost'}
                              style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                            >
                              الكل ({activationCodesList.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setActFilter('FRESH')}
                              className={actFilter === 'FRESH' ? 'btn-gold' : 'btn-ghost'}
                              style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                            >
                              جاهزة للتعليب ({freshCount})
                            </button>
                            <button
                              type="button"
                              onClick={() => setActFilter('REDEEMED')}
                              className={actFilter === 'REDEEMED' ? 'btn-gold' : 'btn-ghost'}
                              style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                            >
                              مستخدمة ومحروقة ({activationCodesList.length - freshCount})
                            </button>
                          </div>
                        </div>

                        {list.length === 0 ? (
                          <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                            لا توجد كروت تفعيل مطابقة للبحث أو الفلتر الحالي.
                          </div>
                        ) : (
                          <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                              <thead>
                                <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                                  <th style={{ padding: '12px' }}>كود التفعيل</th>
                                  <th style={{ padding: '12px' }}>الحالة</th>
                                  <th style={{ padding: '12px' }}>الدفعة</th>
                                  <th style={{ padding: '12px' }}>التاج المستهلك</th>
                                  <th style={{ padding: '12px' }}>السيارة المرتبطة</th>
                                  <th style={{ padding: '12px' }}>تاريخ الاستخدام</th>
                                </tr>
                              </thead>
                              <tbody>
                                {list.map((c) => (
                                  <tr key={c.id || c.code} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: '0.88rem' }}>
                                    <td style={{ padding: '12px' }}>
                                      <button
                                        type="button"
                                        onClick={() => handleCopyCode(c.code)}
                                        style={{
                                          background: 'rgba(212, 175, 55, 0.1)',
                                          border: '1px solid rgba(212, 175, 55, 0.25)',
                                          color: 'var(--gold-primary)',
                                          fontFamily: 'var(--font-mono)',
                                          fontSize: '0.85rem',
                                          fontWeight: 800,
                                          padding: '4px 8px',
                                          borderRadius: '6px',
                                          cursor: 'pointer',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '4px',
                                        }}
                                      >
                                        <span>{c.code}</span>
                                        <span style={{ fontSize: '0.7rem' }}>📋</span>
                                      </button>
                                    </td>
                                    <td style={{ padding: '12px' }}>
                                      {c.isRedeemed ? (
                                        <span className="badge badge-paused">مستخدم (محروق) 🔒</span>
                                      ) : (
                                        <span className="badge badge-active">جاهز للتعليب 🟢</span>
                                      )}
                                    </td>
                                    <td style={{ padding: '12px', fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                      {c.batchNumber || '-'}
                                    </td>
                                    <td style={{ padding: '12px' }}>
                                      {c.usedOnTag ? (
                                        <span className="tag-code">{c.usedOnTag.tagCode}</span>
                                      ) : (
                                        <span style={{ color: 'var(--text-muted)' }}>-</span>
                                      )}
                                    </td>
                                    <td style={{ padding: '12px' }}>
                                      {c.usedOnTag?.car ? (
                                        <span>{c.usedOnTag.car.brand} {c.usedOnTag.car.model}</span>
                                      ) : (
                                        <span style={{ color: 'var(--text-muted)' }}>-</span>
                                      )}
                                    </td>
                                    <td style={{ padding: '12px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                      {c.redeemedAt ? new Date(c.redeemedAt).toLocaleDateString('ar-EG') : 'لم يُستخدم بعد'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

            </div>
          )}

          {/* ════════════════ TAB 2B: TAG BATCHES & INDIVIDUAL PRINTING ════════════════ */}
          {currentTab === 'batches' && (() => {
            const printedBatchesCount = tagBatches.filter((b) => b.isPrinted).length;
            const unprintedBatchesCount = tagBatches.filter((b) => !b.isPrinted && b.printedTagsCount === 0).length;
            const partialBatchesCount = tagBatches.filter((b) => !b.isPrinted && b.printedTagsCount > 0).length;
            const nfcBatchesCount = tagBatches.filter((b) => b.techType === 'NFC_QR').length;
            const qrOnlyBatchesCount = tagBatches.filter((b) => b.techType === 'QR_ONLY').length;
            const totalTagsCount = tagBatches.reduce((sum, b) => sum + (b.totalCount || 0), 0);

            const filteredBatches = tagBatches.filter((b) => {
              if (batchFilter === 'PRINTED' && !b.isPrinted) return false;
              if (batchFilter === 'UNPRINTED' && (b.isPrinted || b.printedTagsCount > 0)) return false;
              if (batchFilter === 'PARTIAL' && (b.isPrinted || b.printedTagsCount === 0)) return false;
              if (batchTechFilter === 'NFC_QR' && b.techType !== 'NFC_QR') return false;
              if (batchTechFilter === 'QR_ONLY' && b.techType !== 'QR_ONLY') return false;
              if (batchSearch.trim()) {
                const q = batchSearch.trim().toLowerCase();
                const matchesName = (b.batchNumber || '').toLowerCase().includes(q);
                const matchesTag = (b.tags || []).some((t) => (t.tagCode || '').toLowerCase().includes(q));
                if (!matchesName && !matchesTag) return false;
              }
              return true;
            });

            const activeBatch =
              filteredBatches.find((b) => b.batchNumber === selectedBatchName) ||
              tagBatches.find((b) => b.batchNumber === selectedBatchName) ||
              filteredBatches[0] ||
              null;

            const activeBatchTags = activeBatch ? (activeBatch.tags || []) : [];
            const visibleBatchTags = activeBatchTags.filter((t) => {
              if (batchTagFilter === 'UNPRINTED' && t.isPrinted) return false;
              if (batchTagFilter === 'PRINTED' && !t.isPrinted) return false;
              if (batchTagFilter === 'IN_STOCK' && t.status !== 'IN_STOCK') return false;
              if (batchTagSearch.trim()) {
                const q = batchTagSearch.trim().toLowerCase();
                const matchesCode = (t.tagCode || '').toLowerCase().includes(q);
                const matchesSecret = (t.secretToken || '').toLowerCase().includes(q);
                if (!matchesCode && !matchesSecret) return false;
              }
              return true;
            });

            const activeSelectedIds = activeBatch ? (selectedTagIdsByBatch[activeBatch.batchNumber] || []) : [];
            const activeSelectedSet = new Set(activeSelectedIds);
            const selectedTagsForPrint = activeBatchTags.filter((t) => activeSelectedSet.has(t.id));

            return (
              <div className="fade-in">
                {/* Summary KPIs */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '24px' }}>
                  <div className="glass-panel" style={{ padding: '18px 20px' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>إجمالي الدفعات (Batches)</div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fff', marginTop: '4px' }} className="number-latin">{tagBatches.length}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>إجمالي {totalTagsCount} ملصق</div>
                  </div>
                  <div className="glass-panel" style={{ padding: '18px 20px', borderColor: 'rgba(16, 185, 129, 0.3)' }}>
                    <div style={{ fontSize: '0.8rem', color: '#34d399', fontWeight: 700 }}>دفعات تم طباعتها ✅</div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#34d399', marginTop: '4px' }} className="number-latin">{printedBatchesCount}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>مكتملة الطباعة</div>
                  </div>
                  <div className="glass-panel" style={{ padding: '18px 20px', borderColor: 'rgba(245, 158, 11, 0.3)' }}>
                    <div style={{ fontSize: '0.8rem', color: '#fbbf24', fontWeight: 700 }}>بانتظار الطباعة ⏳</div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fbbf24', marginTop: '4px' }} className="number-latin">{unprintedBatchesCount}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{partialBatchesCount > 0 ? `+ ${partialBatchesCount} مطبوعة جزئياً` : 'لم تُطبع بعد'}</div>
                  </div>
                  <div className="glass-panel" style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <button
                      type="button"
                      onClick={() => setCurrentTab('generator')}
                      className="btn-gold"
                      style={{ width: '100%', padding: '12px 16px', fontSize: '0.9rem' }}
                    >
                      <PlusCircle size={18} />
                      <span>توليد Batch جديد الآن</span>
                    </button>
                  </div>
                </div>

                {/* Filter & Search Bar */}
                <div className="glass-panel" style={{ padding: '18px 22px', marginBottom: '24px' }}>
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {[
                        { key: 'ALL', label: `كل الدفعات (${tagBatches.length})` },
                        { key: 'UNPRINTED', label: `لم يُطبع (${unprintedBatchesCount})` },
                        { key: 'PARTIAL', label: `طُبع جزئياً (${partialBatchesCount})` },
                        { key: 'PRINTED', label: `تم الطبع (${printedBatchesCount})` },
                      ].map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setBatchFilter(f.key)}
                          className={batchFilter === f.key ? 'btn-gold' : 'btn-ghost'}
                          style={{ fontSize: '0.82rem', padding: '7px 14px', borderRadius: '8px' }}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setBatchTechFilter('ALL')}
                        className={batchTechFilter === 'ALL' ? 'btn-gold' : 'btn-ghost'}
                        style={{ fontSize: '0.78rem', padding: '6px 12px', borderRadius: '8px' }}
                      >
                        كل التقنيات
                      </button>
                      <button
                        type="button"
                        onClick={() => setBatchTechFilter('NFC_QR')}
                        style={{
                          fontSize: '0.78rem',
                          padding: '6px 12px',
                          borderRadius: '8px',
                          fontWeight: 800,
                          cursor: 'pointer',
                          border: batchTechFilter === 'NFC_QR' ? '1.5px solid #a78bfa' : '1px solid var(--border-subtle)',
                          background: batchTechFilter === 'NFC_QR' ? 'rgba(139, 92, 246, 0.25)' : 'transparent',
                          color: batchTechFilter === 'NFC_QR' ? '#ede9fe' : 'var(--text-secondary)',
                        }}
                      >
                        📡 NFC + QR ({nfcBatchesCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setBatchTechFilter('QR_ONLY')}
                        style={{
                          fontSize: '0.78rem',
                          padding: '6px 12px',
                          borderRadius: '8px',
                          fontWeight: 800,
                          cursor: 'pointer',
                          border: batchTechFilter === 'QR_ONLY' ? '1.5px solid #22d3ee' : '1px solid var(--border-subtle)',
                          background: batchTechFilter === 'QR_ONLY' ? 'rgba(6, 182, 212, 0.25)' : 'transparent',
                          color: batchTechFilter === 'QR_ONLY' ? '#cffafe' : 'var(--text-secondary)',
                        }}
                      >
                        📷 QR فقط ({qrOnlyBatchesCount})
                      </button>
                    </div>

                    <div style={{ position: 'relative', minWidth: '280px', flex: '0 1 340px' }}>
                      <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', right: '12px', top: '12px' }} />
                      <input
                        type="text"
                        placeholder="ابحث باسم الدفعة أو كود الـ Tag (#...)..."
                        value={batchSearch}
                        onChange={(e) => setBatchSearch(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '10px 36px 10px 14px',
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '8px',
                          color: '#fff',
                          fontSize: '0.85rem',
                          fontFamily: 'var(--font-arabic)',
                        }}
                      />
                    </div>
                  </div>
                </div>

                {filteredBatches.length === 0 ? (
                  <div className="glass-panel" style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <Package size={48} style={{ opacity: 0.35, marginBottom: '12px' }} />
                    <p style={{ fontSize: '1.05rem', color: '#fff', fontWeight: 700 }}>لا توجد دفعات مطابقة</p>
                    <p style={{ fontSize: '0.85rem', marginTop: '6px' }}>يمكنك توليد Batch جديد من شاشة المولّد أو تغيير فلاتر البحث.</p>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 370px) minmax(0, 1fr)', gap: '20px', alignItems: 'start' }}>
                    {/* RIGHT PANEL: ALL BATCHES LIST */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '78vh', overflowY: 'auto', paddingLeft: '4px' }}>
                      {filteredBatches.map((b) => {
                        const isActive = activeBatch && activeBatch.batchNumber === b.batchNumber;
                        const isPartial = !b.isPrinted && b.printedTagsCount > 0;
                        const displayName = b.batchNumber === 'UNBATCHED' ? 'بدون اسم دفعة' : b.batchNumber;
                        return (
                          <div
                            key={b.batchNumber}
                            onClick={() => {
                              setSelectedBatchName(b.batchNumber);
                              setBatchTagSearch('');
                              setBatchTagFilter('ALL');
                            }}
                            className="glass-panel"
                            style={{
                              padding: '16px',
                              cursor: 'pointer',
                              border: isActive
                                ? '2px solid var(--gold-primary)'
                                : b.isPrinted
                                  ? '1px solid rgba(16, 185, 129, 0.35)'
                                  : '1px solid var(--border-subtle)',
                              background: isActive
                                ? 'rgba(245, 190, 24, 0.08)'
                                : 'rgba(19, 26, 39, 0.85)',
                              transition: 'all 0.16s ease',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
                              <div>
                                <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '0.98rem', color: '#fff', direction: 'ltr', textAlign: 'right' }}>
                                  {displayName}
                                </div>
                                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                  {b.tagType === 'TRUNK_BADGE' && 'ملصق شنطة مدرع'}
                                  {b.tagType === 'NANO_GLASS' && 'ملصق زجاج نانو'}
                                  {b.tagType === 'MIXED' && 'أنواع مختلطة'}
                                  {' • '}
                                  {new Date(b.createdAt).toLocaleDateString('ar-EG')}
                                </div>
                              </div>

                              {/* Printed Mark on Batch */}
                              {b.isPrinted ? (
                                <span className="badge badge-active" style={{ whiteSpace: 'nowrap', fontSize: '0.72rem' }}>
                                  <CheckCheck size={13} />
                                  <span>تم الطبع {b.printCount > 1 ? `(${b.printCount}×)` : ''}</span>
                                </span>
                              ) : isPartial ? (
                                <span className="badge badge-instock" style={{ whiteSpace: 'nowrap', fontSize: '0.72rem' }}>
                                  <Printer size={13} />
                                  <span>جزئي ({b.printedTagsCount}/{b.totalCount})</span>
                                </span>
                              ) : (
                                <span className="badge badge-paused" style={{ whiteSpace: 'nowrap', fontSize: '0.72rem' }}>
                                  <Clock size={13} />
                                  <span>لم يُطبع</span>
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '12px', flexWrap: 'wrap' }}>
                              {b.techType === 'QR_ONLY' ? (
                                <span style={{ fontSize: '0.68rem', background: 'rgba(6, 182, 212, 0.16)', color: '#22d3ee', border: '1px solid rgba(6, 182, 212, 0.35)', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>
                                  📷 QR فقط
                                </span>
                              ) : b.techType === 'MIXED' ? (
                                <span style={{ fontSize: '0.68rem', background: 'rgba(245, 190, 24, 0.16)', color: '#fde68a', border: '1px solid rgba(245, 190, 24, 0.35)', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>
                                  🔀 مختلط
                                </span>
                              ) : (
                                <span style={{ fontSize: '0.68rem', background: 'rgba(139, 92, 246, 0.16)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.35)', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>
                                  📡 NFC + QR
                                </span>
                              )}
                              <span>الكل: <b style={{ color: '#fff' }}>{b.totalCount}</b></span>
                              <span>•</span>
                              <span>بالمخزن: <b style={{ color: '#38bdf8' }}>{b.inStockCount}</b></span>
                              <span>•</span>
                              <span>مطبوع: <b style={{ color: '#34d399' }}>{b.printedTagsCount}/{b.totalCount}</b></span>
                            </div>

                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openPrintStudioForStickers(
                                    b.tags,
                                    `دفعة ملصقات: ${displayName}`,
                                    `طباعة الدفعة بالكامل (${b.totalCount} ملصق)`,
                                    {
                                      batchNumber: b.batchNumber,
                                      tagIds: (b.tags || []).map((t) => t.id).filter(Boolean),
                                      markFullBatch: true,
                                    }
                                  );
                                }}
                                className="btn-gold"
                                style={{ flex: 1, fontSize: '0.78rem', padding: '7px 10px', borderRadius: '8px' }}
                              >
                                <Printer size={14} />
                                <span>طباعة الباتش ({b.totalCount})</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleBatchPrinted(b, !b.isPrinted);
                                }}
                                className="btn-ghost"
                                title={b.isPrinted ? 'إلغاء علامة الطبع' : 'تحديد الباتش كمطبوع'}
                                style={{
                                  fontSize: '0.75rem',
                                  padding: '7px 10px',
                                  borderRadius: '8px',
                                  color: b.isPrinted ? '#34d399' : 'var(--text-secondary)',
                                  borderColor: b.isPrinted ? 'rgba(16, 185, 129, 0.4)' : 'var(--border-subtle)',
                                }}
                              >
                                <Check size={14} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* LEFT PANEL: SELECTED BATCH DETAILS & INDIVIDUAL / SELECTIVE PRINTING */}
                    {activeBatch && (
                      <div className="glass-panel" style={{ padding: '24px' }}>
                        {/* Batch Header */}
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px', paddingBottom: '18px', borderBottom: '1px solid var(--border-subtle)', marginBottom: '18px' }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                              <h3 style={{ fontSize: '1.25rem', fontWeight: 900, color: '#fff', fontFamily: 'var(--font-mono)', direction: 'ltr' }}>
                                {activeBatch.batchNumber === 'UNBATCHED' ? 'بدون اسم دفعة' : activeBatch.batchNumber}
                              </h3>
                              {activeBatch.techType === 'QR_ONLY' ? (
                                <span className="badge" style={{ background: 'rgba(6, 182, 212, 0.18)', color: '#22d3ee', border: '1px solid rgba(6, 182, 212, 0.4)' }}>
                                  📷 منتج QR فقط (بدون NFC)
                                </span>
                              ) : activeBatch.techType === 'MIXED' ? (
                                <span className="badge" style={{ background: 'rgba(245, 190, 24, 0.18)', color: '#fde68a', border: '1px solid rgba(245, 190, 24, 0.4)' }}>
                                  🔀 مختلط ({activeBatch.nfcCount} NFC + {activeBatch.qrOnlyCount} QR)
                                </span>
                              ) : (
                                <span className="badge" style={{ background: 'rgba(139, 92, 246, 0.18)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.4)' }}>
                                  📡 منتج NFC + QR
                                </span>
                              )}
                              {activeBatch.isPrinted ? (
                                <span className="badge badge-active">
                                  <CheckCheck size={14} />
                                  <span>تم طبع الباتش بالكامل</span>
                                </span>
                              ) : activeBatch.printedTagsCount > 0 ? (
                                <span className="badge badge-instock">
                                  <Printer size={14} />
                                  <span>طُبع {activeBatch.printedTagsCount} من {activeBatch.totalCount}</span>
                                </span>
                              ) : (
                                <span className="badge badge-paused">
                                  <Clock size={14} />
                                  <span>لم يُطبع بعد</span>
                                </span>
                              )}
                            </div>
                            <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: '6px' }}>
                              اختر ملصقات محددة للطباعة الجزئية، أو اضغط "طباعة فردية" على أي ملصق، أو اطبع الباتش بالكامل.
                              {activeBatch.printedAt && (
                                <span style={{ color: '#34d399', marginRight: '8px' }}>
                                  • آخر طباعة: {new Date(activeBatch.printedAt).toLocaleString('ar-EG')}
                                </span>
                              )}
                            </p>
                          </div>

                          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              disabled={selectedTagsForPrint.length === 0}
                              onClick={() =>
                                openPrintStudioForStickers(
                                  selectedTagsForPrint,
                                  `مختارات من دفعة: ${activeBatch.batchNumber}`,
                                  `طباعة ${selectedTagsForPrint.length} ملصق مختار من الدفعة`,
                                  {
                                    batchNumber: activeBatch.batchNumber,
                                    tagIds: selectedTagsForPrint.map((t) => t.id).filter(Boolean),
                                    markFullBatch: selectedTagsForPrint.length === activeBatchTags.length,
                                  }
                                )
                              }
                              className="btn-gold"
                              style={{
                                fontSize: '0.86rem',
                                padding: '9px 16px',
                                opacity: selectedTagsForPrint.length === 0 ? 0.45 : 1,
                                cursor: selectedTagsForPrint.length === 0 ? 'not-allowed' : 'pointer',
                                background: selectedTagsForPrint.length > 0 ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : undefined,
                                color: selectedTagsForPrint.length > 0 ? '#fff' : undefined,
                              }}
                            >
                              <Printer size={16} />
                              <span>طباعة المحدد فقط ({selectedTagsForPrint.length})</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                openPrintStudioForStickers(
                                  activeBatchTags,
                                  `دفعة ملصقات: ${activeBatch.batchNumber}`,
                                  `طباعة الدفعة بالكامل (${activeBatchTags.length} ملصق)`,
                                  {
                                    batchNumber: activeBatch.batchNumber,
                                    tagIds: activeBatchTags.map((t) => t.id).filter(Boolean),
                                    markFullBatch: true,
                                  }
                                )
                              }
                              className="btn-gold"
                              style={{ fontSize: '0.86rem', padding: '9px 16px' }}
                            >
                              <Printer size={16} />
                              <span>طباعة الباتش بالكامل ({activeBatchTags.length})</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleBatchPrinted(activeBatch, !activeBatch.isPrinted)}
                              className="btn-ghost"
                              style={{ fontSize: '0.82rem', padding: '9px 14px' }}
                            >
                              <Check size={15} />
                              <span>{activeBatch.isPrinted ? 'إلغاء علامة الطبع' : 'تحديد كمطبوع'}</span>
                            </button>
                          </div>
                        </div>

                        {/* Inside-Batch Filter & Selection Controls */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {[
                              { key: 'ALL', label: `الكل (${activeBatchTags.length})` },
                              { key: 'UNPRINTED', label: `غير مطبوع (${activeBatch.unprintedTagsCount})` },
                              { key: 'PRINTED', label: `تم طبعه (${activeBatch.printedTagsCount})` },
                              { key: 'IN_STOCK', label: `بالمخزن (${activeBatch.inStockCount})` },
                            ].map((st) => (
                              <button
                                key={st.key}
                                type="button"
                                onClick={() => setBatchTagFilter(st.key)}
                                style={{
                                  background: batchTagFilter === st.key ? 'var(--gold-primary)' : 'rgba(255,255,255,0.05)',
                                  color: batchTagFilter === st.key ? '#000' : 'var(--text-secondary)',
                                  border: 'none',
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  fontWeight: 700,
                                  fontSize: '0.8rem',
                                  cursor: 'pointer',
                                }}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>

                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                            <input
                              type="text"
                              placeholder="بحث بكود التاج (#...)"
                              value={batchTagSearch}
                              onChange={(e) => setBatchTagSearch(e.target.value)}
                              style={{
                                padding: '7px 12px',
                                background: 'var(--bg-input)',
                                color: '#fff',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: '8px',
                                fontSize: '0.82rem',
                                width: '170px',
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => selectTagsInBatch(activeBatch.batchNumber, visibleBatchTags.map((t) => t.id))}
                              className="btn-ghost"
                              style={{ fontSize: '0.78rem', padding: '6px 10px' }}
                            >
                              تحديد الكل ({visibleBatchTags.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => selectTagsInBatch(activeBatch.batchNumber, activeBatchTags.filter((t) => !t.isPrinted).map((t) => t.id))}
                              className="btn-ghost"
                              style={{ fontSize: '0.78rem', padding: '6px 10px' }}
                            >
                              تحديد غير المطبوع
                            </button>
                            {activeSelectedIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => selectTagsInBatch(activeBatch.batchNumber, [])}
                                className="btn-ghost"
                                style={{ fontSize: '0.78rem', padding: '6px 10px', color: '#f87171' }}
                              >
                                إلغاء التحديد
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Tags Grid Inside Active Batch */}
                        {visibleBatchTags.length === 0 ? (
                          <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                            لا توجد ملصقات مطابقة للبحث أو الفلتر داخل هذه الدفعة.
                          </div>
                        ) : (
                          <div className="print-sheet-grid cols-3">
                            {visibleBatchTags.map((t) => {
                              const isSelected = activeSelectedSet.has(t.id);
                              return (
                                <div
                                  key={t.id}
                                  onClick={() => toggleBatchTagSelection(activeBatch.batchNumber, t.id)}
                                  className="print-tag-card"
                                  style={{
                                    cursor: 'pointer',
                                    border: isSelected
                                      ? '2px solid var(--gold-primary)'
                                      : t.isPrinted
                                        ? '1px solid rgba(16, 185, 129, 0.4)'
                                        : '1px solid var(--border-subtle)',
                                    background: isSelected ? 'rgba(245, 190, 24, 0.08)' : undefined,
                                    boxShadow: isSelected ? '0 0 18px rgba(245, 190, 24, 0.2)' : undefined,
                                    transition: 'all 0.15s ease',
                                    paddingTop: '40px',
                                  }}
                                >
                                  {/* Selection Checkbox */}
                                  <div
                                    style={{
                                      position: 'absolute',
                                      top: '10px',
                                      right: '10px',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      background: isSelected ? 'var(--gold-primary)' : 'rgba(255,255,255,0.08)',
                                      color: isSelected ? '#000' : 'var(--text-secondary)',
                                      fontSize: '0.68rem',
                                      fontWeight: 800,
                                      padding: '3px 8px',
                                      borderRadius: '6px',
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => {}}
                                      style={{ accentColor: '#000', cursor: 'pointer' }}
                                    />
                                    <span>{isSelected ? 'محدد' : 'اختيار'}</span>
                                  </div>

                                  {/* Printed Status Badge */}
                                  <div
                                    style={{
                                      position: 'absolute',
                                      top: '10px',
                                      left: '10px',
                                      background: t.isPrinted ? 'rgba(16, 185, 129, 0.18)' : 'rgba(245, 158, 11, 0.15)',
                                      border: t.isPrinted ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(245, 158, 11, 0.35)',
                                      color: t.isPrinted ? '#34d399' : '#fbbf24',
                                      fontSize: '0.62rem',
                                      fontWeight: 800,
                                      padding: '2px 7px',
                                      borderRadius: '6px',
                                    }}
                                  >
                                    {t.isPrinted ? '✓ تم طبعه' : 'غير مطبوع'}
                                  </div>

                                  <div style={{ marginBottom: '10px' }}>
                                    <StickerTemplateVisual tag={t} maxHeight="190px" />
                                  </div>
                                  <div style={{ fontWeight: 800, fontSize: '1.1rem', color: '#fff' }} className="tag-code">
                                    {t.tagCode}
                                  </div>
                                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                    {t.tagType === 'TRUNK_BADGE' ? 'ملصق شنطة مدرع' : 'ملصق زجاج نانو'} • {t.status}
                                  </div>
                                  <div style={{ marginTop: '5px' }}>
                                    {t.hasNfc === false ? (
                                      <span style={{ fontSize: '0.65rem', background: 'rgba(6, 182, 212, 0.16)', color: '#22d3ee', border: '1px solid rgba(6, 182, 212, 0.35)', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>
                                        📷 QR فقط
                                      </span>
                                    ) : (
                                      <span style={{ fontSize: '0.65rem', background: 'rgba(139, 92, 246, 0.16)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.35)', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>
                                        📡 NFC + QR
                                      </span>
                                    )}
                                  </div>
                                  {t.hasNfc !== false && (
                                    <div
                                      style={{ fontSize: '0.60rem', color: '#9ca3af', fontFamily: 'var(--font-mono)', marginTop: '6px', cursor: 'pointer', wordBreak: 'break-all', lineHeight: 1.35 }}
                                      title={t.secretToken ? `اضغط لنسخ رابط NFC بالكامل: https://rakna.tech/t/${t.secretToken}` : ''}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (t.secretToken) {
                                          const fullUrl = `https://rakna.tech/t/${t.secretToken}`;
                                          navigator.clipboard.writeText(fullUrl);
                                          showToast(`تم نسخ رابط NFC: ${fullUrl}`);
                                        }
                                      }}
                                    >
                                      {t.secretToken ? `https://rakna.tech/t/${t.secretToken}` : ''} 📋
                                    </div>
                                  )}

                                  {/* Individual Single-Tag Print Button */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openPrintStudioForStickers(
                                        [t],
                                        `طباعة فردية: ${t.tagCode}`,
                                        `ملصق منفرد من الدفعة (${activeBatch.batchNumber})`,
                                        {
                                          batchNumber: activeBatch.batchNumber,
                                          tagIds: [t.id].filter(Boolean),
                                          markFullBatch: activeBatchTags.length === 1,
                                        }
                                      );
                                    }}
                                    className="btn-ghost"
                                    style={{
                                      width: '100%',
                                      justifyContent: 'center',
                                      marginTop: '10px',
                                      padding: '6px 10px',
                                      fontSize: '0.78rem',
                                      borderColor: 'rgba(245, 190, 24, 0.35)',
                                      color: 'var(--gold-primary)',
                                    }}
                                  >
                                    <Printer size={14} />
                                    <span>طباعة فردية ({t.tagCode})</span>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ════════════════ TAB 3: ORDERS & LOGISTICS ════════════════ */}
          {currentTab === 'orders' && (
            <div className="fade-in">
              <div className="glass-panel" style={{ padding: '24px', marginBottom: '24px' }}>
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    {['ALL', 'PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((st) => (
                      <button
                        key={st}
                        onClick={() => setOrderFilter(st)}
                        style={{
                          background: orderFilter === st ? 'var(--gold-primary)' : 'rgba(255,255,255,0.05)',
                          color: orderFilter === st ? '#000' : 'var(--text-secondary)',
                          border: 'none',
                          padding: '8px 16px',
                          borderRadius: '8px',
                          fontWeight: 700,
                          fontSize: '0.85rem',
                          cursor: 'pointer',
                        }}
                      >
                        {st === 'ALL' && 'كافة الطلبات'}
                        {st === 'PENDING' && 'قيد المراجعة'}
                        {st === 'PROCESSING' && 'جاري التجهيز'}
                        {st === 'SHIPPED' && 'تم الشحن'}
                        {st === 'DELIVERED' && 'تم التسليم'}
                        {st === 'CANCELLED' && 'الملغية ❌'}
                      </button>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      onClick={handleClearAllOrders}
                      style={{
                        background: 'rgba(239, 68, 68, 0.12)',
                        color: '#ef4444',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        fontWeight: 700,
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Trash2 size={15} />
                      تصفير الإيرادات ومسح الطلبات
                    </button>

                    <select
                      value={govFilter}
                      onChange={(e) => setGovFilter(e.target.value)}
                      style={{
                        background: 'var(--bg-input)',
                        color: '#fff',
                        border: '1px solid var(--border-subtle)',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        fontFamily: 'var(--font-arabic)',
                        fontSize: '0.85rem',
                      }}
                    >
                      <option value="ALL">كل المحافظات المصرية</option>
                      {egyptianGovernorates.map((gov) => (
                        <option key={gov} value={gov}>{gov}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Orders Table */}
              <div className="glass-panel" style={{ padding: '24px' }}>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                        <th style={{ padding: '12px' }}>رقم الطلب</th>
                        <th style={{ padding: '12px' }}>العميل والهاتف</th>
                        <th style={{ padding: '12px' }}>المحافظة والعنوان</th>
                        <th style={{ padding: '12px' }}>إجمالي الفاتورة</th>
                        <th style={{ padding: '12px' }}>طريقة الدفع</th>
                        <th style={{ padding: '12px' }}>حالة الشحن</th>
                        <th style={{ padding: '12px' }}>تحديث الحالة</th>
                        <th style={{ padding: '12px', textAlign: 'center' }}>بوليصة الشحن</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan="7" style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                            لا توجد طلبات تطابق الفلاتر المحددة
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((order) => (
                          <tr key={order.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: '0.88rem' }}>
                            <td style={{ padding: '16px 12px' }} className="tag-code">{order.orderNumber}</td>
                            <td style={{ padding: '16px 12px' }}>
                              <div style={{ fontWeight: 700, color: '#fff' }}>{order.recipientName}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }} className="number-latin">{order.phone}</div>
                            </td>
                            <td style={{ padding: '16px 12px' }}>
                              <div style={{ fontWeight: 600 }}>{order.governorate}</div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{order.addressDetails}</div>
                            </td>
                            <td style={{ padding: '16px 12px' }}>
                              <div style={{ fontWeight: 800, color: 'var(--gold-primary)' }} className="number-latin">
                                {order.totalPrice} EGP
                              </div>
                              {order.items && order.items.length > 0 && (
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px', maxWidth: '200px', lineHeight: 1.3 }}>
                                  {order.items.map((it) => `${it.productName || 'ملصق'} (x${it.quantity})`).join('، ')}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '16px 12px' }}>
                              <span style={{ fontSize: '0.78rem', background: 'rgba(255,255,255,0.06)', padding: '4px 8px', borderRadius: '6px' }}>
                                الدفع عند الاستلام
                              </span>
                            </td>
                            <td style={{ padding: '16px 12px' }}>
                              {order.status === 'SHIPPED' && <span className="badge badge-instock">جاري الشحن 🚚</span>}
                              {order.status === 'PENDING' && <span className="badge badge-paused">قيد المراجعة ⏳</span>}
                              {order.status === 'PROCESSING' && <span className="badge badge-paused">جاري التجهيز 📦</span>}
                              {order.status === 'DELIVERED' && <span className="badge badge-active">تم التسليم ✅</span>}
                              {order.status === 'CANCELLED' && <span className="badge badge-blocked">ملغي ❌</span>}
                            </td>
                            <td style={{ padding: '16px 12px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <select
                                  value={order.status}
                                  onChange={(e) => handleUpdateOrderStatus(order.id, e.target.value)}
                                  style={{
                                    background: 'var(--bg-input)',
                                    color: '#fff',
                                    border: '1px solid var(--border-subtle)',
                                    padding: '6px 10px',
                                    borderRadius: '8px',
                                    fontFamily: 'var(--font-arabic)',
                                    fontSize: '0.8rem',
                                  }}
                                >
                                  <option value="PENDING">قيد المراجعة</option>
                                  <option value="PROCESSING">جاري التجهيز</option>
                                  <option value="SHIPPED">تم الشحن</option>
                                  <option value="DELIVERED">تم التسليم</option>
                                  <option value="CANCELLED">إلغاء الطلب</option>
                                </select>
                                {order.status === 'CANCELLED' && (
                                  <button
                                    onClick={() => handleDeleteOrder(order.id, order.orderNumber)}
                                    title="حذف الطلب نهائياً من قاعدة البيانات"
                                    style={{
                                      background: 'rgba(239, 68, 68, 0.15)',
                                      border: '1px solid #ef4444',
                                      color: '#ef4444',
                                      borderRadius: '8px',
                                      padding: '5px 10px',
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      fontSize: '0.78rem',
                                      fontWeight: 700,
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    <Trash2 size={13} />
                                    حذف الطلب
                                  </button>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: '16px 12px', textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => handleOpenShippingSlip(order)}
                                className="btn-gold"
                                style={{
                                  padding: '7px 14px',
                                  fontSize: '0.82rem',
                                  fontWeight: 800,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  whiteSpace: 'nowrap',
                                }}
                                title="طباعة بوليصة شحن وتفاصيل العميل"
                              >
                                <Printer size={15} />
                                <span>طباعة الشحن</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ════════════════ TAB 4: TAGS DIRECTORY ════════════════ */}
          {currentTab === 'tags' && (
            <div className="fade-in">
              <div className="glass-panel" style={{ padding: '24px', marginBottom: '24px' }}>
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {['ALL', 'ACTIVE', 'UNASSIGNED', 'PAUSED', 'IN_STOCK'].map((st) => (
                      <button
                        key={st}
                        onClick={() => setTagFilter(st)}
                        style={{
                          background: tagFilter === st ? 'var(--gold-primary)' : 'rgba(255,255,255,0.05)',
                          color: tagFilter === st ? '#000' : 'var(--text-secondary)',
                          border: 'none',
                          padding: '8px 16px',
                          borderRadius: '8px',
                          fontWeight: 700,
                          fontSize: '0.85rem',
                          cursor: 'pointer',
                        }}
                      >
                        {st === 'ALL' && 'كافة الملصقات'}
                        {st === 'ACTIVE' && 'نشط ومربوط بسيارة'}
                        {st === 'UNASSIGNED' && 'متاح بالمحفظة'}
                        {st === 'PAUSED' && 'متوقف مؤقتاً'}
                        {st === 'IN_STOCK' && 'بالمخزن (جديد)'}
                      </button>
                    ))}
                  </div>

                  <div style={{ position: 'relative', minWidth: '260px' }}>
                    <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', right: '12px', top: '12px' }} />
                    <input
                      type="text"
                      placeholder="ابحث بكود الـ Tag أو موديل السيارة..."
                      value={tagSearch}
                      onChange={(e) => setTagSearch(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '10px 36px 10px 14px',
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        color: '#fff',
                        fontSize: '0.85rem',
                        fontFamily: 'var(--font-arabic)',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Tags Table */}
              <div className="glass-panel" style={{ padding: '24px' }}>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                        <th style={{ padding: '12px' }}>كود الـ Tag</th>
                        <th style={{ padding: '12px' }}>كود التفعيل (باكدج)</th>
                        <th style={{ padding: '12px' }}>النوع والخامة</th>
                        <th style={{ padding: '12px' }}>حالة الملصق</th>
                        <th style={{ padding: '12px' }}>السيارة المربوطة</th>
                        <th style={{ padding: '12px' }}>المالك</th>
                        <th style={{ padding: '12px' }}>الدفعة</th>
                        <th style={{ padding: '12px' }}>سجل المسح</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTags.map((t) => (
                        <tr key={t.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: '0.88rem' }}>
                          <td style={{ padding: '14px 12px' }} className="tag-code">{t.tagCode}</td>
                          <td style={{ padding: '14px 12px' }}>
                            {t.activationCode ? (
                              <button
                                onClick={() => handleCopyCode(t.activationCode)}
                                title="اضغط لنسخ كود التفعيل"
                                style={{
                                  background: 'rgba(212, 175, 55, 0.1)',
                                  border: '1px solid rgba(212, 175, 55, 0.25)',
                                  color: 'var(--gold-primary)',
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '0.82rem',
                                  fontWeight: 800,
                                  padding: '4px 8px',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                              >
                                <span>{t.activationCode}</span>
                                <span style={{ fontSize: '0.7rem' }}>📋</span>
                              </button>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>-</span>
                            )}
                          </td>
                          <td style={{ padding: '14px 12px' }}>
                            <div>{t.tagType === 'TRUNK_BADGE' ? 'ملصق شنطة مدرع' : 'ملصق زجاج نانو'}</div>
                            <div style={{ fontSize: '0.72rem', marginTop: '2px', color: t.hasNfc === false ? '#22d3ee' : '#c4b5fd', fontWeight: 700 }}>
                              {t.hasNfc === false ? '📷 QR فقط' : '📡 NFC + QR'}
                            </div>
                          </td>
                          <td style={{ padding: '14px 12px' }}>
                            {t.status === 'ACTIVE' && <span className="badge badge-active">نشط 🟢</span>}
                            {t.status === 'UNASSIGNED' && <span className="badge badge-instock">متاح للربط ⚪</span>}
                            {t.status === 'PAUSED' && <span className="badge badge-paused">متوقف ⏸️</span>}
                            {t.status === 'IN_STOCK' && <span className="badge badge-instock">بالمخزن 📦</span>}
                          </td>
                          <td style={{ padding: '14px 12px' }}>
                            {t.car ? (
                              <div>
                                <span style={{ fontWeight: 700, color: '#fff' }}>{t.car.brand} {t.car.model}</span>
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginRight: '6px' }}>({t.car.colorName})</span>
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>غير مربوط</span>
                            )}
                          </td>
                          <td style={{ padding: '14px 12px' }}>
                            {t.user ? t.user.name : <span style={{ color: 'var(--text-muted)' }}>-</span>}
                          </td>
                          <td style={{ padding: '14px 12px' }} className="number-latin">
                            {t.batchNumber || '-'}
                          </td>
                          <td style={{ padding: '14px 12px' }} className="number-latin">
                            {t._count?.scanLogs ?? 0} مسح
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ════════════════ TAB 5: USERS & CARS ════════════════ */}
          {currentTab === 'users' && (
            <div className="fade-in">
              <div className="glass-panel" style={{ padding: '24px' }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', marginBottom: '20px' }}>
                  قائمة مالكي المركبات المسجلين ({usersList.length})
                </h3>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                        <th style={{ padding: '12px' }}>اسم المالك</th>
                        <th style={{ padding: '12px' }}>رقم الهاتف</th>
                        <th style={{ padding: '12px' }}>التحقق (OTP)</th>
                        <th style={{ padding: '12px' }}>السيارات</th>
                        <th style={{ padding: '12px' }}>الملصقات</th>
                        <th style={{ padding: '12px' }}>حالة الحساب</th>
                        <th style={{ padding: '12px' }}>إجراء الإدارة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usersList.map((user) => (
                        <tr key={user.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: '0.88rem' }}>
                          <td style={{ padding: '14px 12px', fontWeight: 700, color: '#fff' }}>{user.name}</td>
                          <td style={{ padding: '14px 12px' }} className="number-latin">{user.phone}</td>
                          <td style={{ padding: '14px 12px' }}>
                            {user.isVerified ? (
                              <span style={{ color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem' }}>
                                <CheckCircle2 size={16} /> تم التحقق
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>غير مؤكد</span>
                            )}
                          </td>
                          <td style={{ padding: '14px 12px' }}>
                            {user.cars && user.cars.length > 0 ? (
                              <div>
                                {user.cars.map((c) => (
                                  <div key={c.id} style={{ fontSize: '0.8rem' }}>
                                    🚗 {c.brand} {c.model} ({c.isActivated ? 'مفعلة' : 'غير مفعلة'})
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>لا توجد سيارات</span>
                            )}
                          </td>
                          <td style={{ padding: '14px 12px' }} className="number-latin">
                            {user.tags?.length ?? 0} ملصق
                          </td>
                          <td style={{ padding: '14px 12px' }}>
                            {user.isBlocked ? (
                              <span className="badge badge-blocked">محظور 🚫</span>
                            ) : (
                              <span className="badge badge-active">نشط 🟢</span>
                            )}
                          </td>
                          <td style={{ padding: '14px 12px' }}>
                            <button
                              onClick={() => handleToggleUserBlock(user.id)}
                              style={{
                                background: user.isBlocked ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                                color: user.isBlocked ? '#34d399' : '#f87171',
                                border: '1px solid rgba(255,255,255,0.1)',
                                padding: '6px 12px',
                                borderRadius: '8px',
                                cursor: 'pointer',
                                fontSize: '0.8rem',
                                fontWeight: 700,
                              }}
                            >
                              {user.isBlocked ? 'فك الحظر' : 'حظر الحساب'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              TAB: WHATSAPP GATEWAY & LIVE OTP OUTBOX
              ═══════════════════════════════════════════════════════════════════ */}
          {currentTab === 'whatsapp' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              {/* WhatsApp QR Code Device Pairing Card */}
              <div className="kpi-card gold-glow-border fade-in" style={{
                padding: '28px',
                background: 'linear-gradient(135deg, rgba(20, 27, 39, 0.98) 0%, rgba(16, 24, 38, 0.98) 100%)',
                border: instanceState === 'authorized' ? '1px solid rgba(37, 211, 102, 0.4)' : '1px solid var(--border-gold)',
                boxShadow: instanceState === 'authorized' ? '0 8px 32px rgba(37, 211, 102, 0.15)' : 'var(--shadow-gold)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      background: instanceState === 'authorized' ? 'rgba(37, 211, 102, 0.2)' : 'rgba(245, 190, 24, 0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <QrCode color={instanceState === 'authorized' ? '#25D366' : 'var(--gold-primary)'} size={24} />
                    </div>
                    <div>
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span>ربط رقم الواتساب عبر QR Code (سيرفر Baileys المجاني 🚀)</span>
                        {instanceState === 'authorized' ? (
                          <span style={{
                            background: '#25D366',
                            color: '#000',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            padding: '3px 8px',
                            borderRadius: '10px',
                          }}>
                            متصل ونشط 🟢
                          </span>
                        ) : (
                          <span style={{
                            background: 'rgba(239, 68, 68, 0.2)',
                            color: '#f87171',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            padding: '3px 8px',
                            borderRadius: '10px',
                          }}>
                            بانتظار المسح بالهاتف 📷
                          </span>
                        )}
                      </h3>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        امسح رمز الـ QR بهاتفك من تطبيق واتساب لربط رقمك عبر خادم Baileys المباشر (مجاني 100% للأبد وبدون أي اشتراكات أو أطراف ثالثة).
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      onClick={loadQrAndState}
                      disabled={isLoadingQr}
                      className="btn-ghost"
                      style={{ fontSize: '0.82rem', gap: '6px' }}
                    >
                      <RefreshCw size={14} className={isLoadingQr ? 'animate-spin' : ''} />
                      <span>{isLoadingQr ? 'جاري التحميل...' : 'تحديث الـ QR'}</span>
                    </button>
                    {instanceState === 'authorized' && (
                      <button
                        onClick={handleLogoutInstance}
                        style={{
                          background: 'rgba(239, 68, 68, 0.15)',
                          color: '#f87171',
                          border: '1px solid rgba(239, 68, 68, 0.3)',
                          padding: '7px 14px',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          fontSize: '0.82rem',
                          fontWeight: 700,
                        }}
                      >
                        فصل الرقم وربط رقم آخر
                      </button>
                    )}
                  </div>
                </div>

                {instanceState === 'authorized' ? (
                  <div style={{
                    padding: '24px',
                    borderRadius: '14px',
                    background: 'rgba(37, 211, 102, 0.08)',
                    border: '1px solid rgba(37, 211, 102, 0.25)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '18px',
                    flexWrap: 'wrap',
                  }}>
                    <div style={{
                      width: '60px',
                      height: '60px',
                      borderRadius: '50%',
                      background: 'rgba(37, 211, 102, 0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <CheckCircle2 color="#25D366" size={32} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: '#fff', fontWeight: 800, fontSize: '1.1rem' }}>
                        تم ربط وتوثيق رقم الواتساب بنجاح! 🚀
                      </div>
                      <p style={{ color: '#a7f3d0', fontSize: '0.85rem', margin: '4px 0 0', lineHeight: 1.5 }}>
                        النسخة متصلة ومصرح لها بالإرسال. عند قيام أي مستخدم بطلب كود OTP في تطبيق الهاتف، سيتم إرساله تلقائياً من رقمك المسجل هنا.
                      </p>
                      <div style={{ display: 'flex', gap: '16px', marginTop: '10px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        <span>المزود: <strong style={{ color: 'var(--gold-primary)' }}>{waConfig.provider === 'BAILEYS' ? 'Baileys (خادم محلي مستقل)' : waConfig.provider}</strong></span>
                        <span>الحالة: <strong style={{ color: '#25D366' }}>Active / Authorized</strong></span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'auto 1fr',
                    gap: '24px',
                    alignItems: 'center',
                    background: 'rgba(0,0,0,0.3)',
                    padding: '20px',
                    borderRadius: '16px',
                    border: '1px solid var(--border-subtle)',
                  }}>
                    {/* QR Code Container */}
                    <div style={{
                      width: '240px',
                      height: '240px',
                      background: '#fff',
                      padding: '12px',
                      borderRadius: '16px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                      position: 'relative',
                    }}>
                      {isLoadingQr ? (
                        <div style={{ textAlign: 'center', color: '#000' }}>
                          <RefreshCw size={28} className="animate-spin" color="#000" style={{ margin: '0 auto 8px' }} />
                          <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>جاري استخراج الـ QR...</div>
                        </div>
                      ) : qrImage ? (
                        <img
                          src={qrImage}
                          alt="WhatsApp QR Code"
                          style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                        />
                      ) : (
                        <div style={{ textAlign: 'center', color: '#000' }}>
                          <QrCode size={40} color="#000" style={{ margin: '0 auto 8px', opacity: 0.5 }} />
                          <button
                            onClick={loadQrAndState}
                            style={{
                              background: '#25D366',
                              color: '#000',
                              border: 'none',
                              padding: '6px 14px',
                              borderRadius: '8px',
                              fontWeight: 800,
                              cursor: 'pointer',
                              fontSize: '0.8rem',
                            }}
                          >
                            عرض رمز الـ QR
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Step-by-Step Instructions */}
                    <div>
                      <div style={{ color: 'var(--gold-primary)', fontWeight: 800, fontSize: '1rem', marginBottom: '12px' }}>
                        خطوات مسح الـ QR وتوثيق الرقم:
                      </div>
                      <ol style={{
                        paddingRight: '20px',
                        margin: 0,
                        color: 'var(--text-secondary)',
                        fontSize: '0.88rem',
                        lineHeight: 1.8,
                      }}>
                        <li>افتح تطبيق <strong>واتساب</strong> على هاتفك المحمول.</li>
                        <li>اضغط على <strong>القائمة (⋮)</strong> في أندرويد أو <strong>الإعدادات</strong> في آيفون.</li>
                        <li>اختر <strong>الأجهزة المرتبطة (Linked Devices)</strong>.</li>
                        <li>اضغط على <strong>ربط جهاز (Link a Device)</strong> ووجّه كاميرا الهاتف نحو الـ QR المقابل.</li>
                        <li>سيتم التعرف على الرقم وتحديث حالته إلى <strong>متصل 🟢</strong> تلقائياً في ثوانٍ!</li>
                      </ol>

                      <div style={{
                        marginTop: '16px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        background: 'rgba(245, 190, 24, 0.08)',
                        padding: '10px 14px',
                        borderRadius: '10px',
                        border: '1px solid rgba(245, 190, 24, 0.2)',
                        fontSize: '0.8rem',
                        color: 'var(--gold-primary)',
                      }}>
                        <Clock size={16} />
                        <span>يتجدد رمز الـ QR تلقائياً كل دقيقة لضمان الأمان.</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* ═══════════════════════════════════════════════════════════════
                  BOX: OTP MESSAGE TEMPLATE CUSTOMIZATION & LIVE PREVIEW
                  ═══════════════════════════════════════════════════════════════ */}
              <div className="kpi-card gold-glow-border fade-in" style={{
                padding: '28px',
                background: 'linear-gradient(135deg, rgba(20, 27, 39, 0.98) 0%, rgba(16, 24, 38, 0.98) 100%)',
              }}>
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      background: 'rgba(245, 190, 24, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <Edit3 color="var(--gold-primary)" size={24} />
                    </div>
                    <div>
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span>صندوق تعديل رسالة الواتساب مع كود الـ OTP</span>
                        <span style={{
                          background: 'rgba(245, 190, 24, 0.2)',
                          color: 'var(--gold-primary)',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          padding: '3px 8px',
                          borderRadius: '10px',
                          border: '1px solid rgba(245, 190, 24, 0.3)',
                        }}>
                          تخصيص مباشر ✍️
                        </span>
                      </h3>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        عدّل النص الذي يصل للعملاء على واتساب عند تسجيل الدخول أو طلب رمز التحقق في تطبيق ركنة.
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={handleResetOtpTemplate}
                      className="btn-ghost"
                      style={{ fontSize: '0.82rem', gap: '6px' }}
                      title="استعادة النص المقترح الافتراضي"
                    >
                      <RotateCcw size={14} />
                      <span>الافتراضي</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveOtpTemplate}
                      disabled={isSavingTemplate}
                      style={{
                        background: 'linear-gradient(135deg, #f5be18 0%, #e5aa09 100%)',
                        color: '#000',
                        fontWeight: 800,
                        border: 'none',
                        padding: '9px 18px',
                        borderRadius: '10px',
                        cursor: 'pointer',
                        fontSize: '0.85rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        boxShadow: '0 2px 10px rgba(245, 190, 24, 0.35)',
                      }}
                    >
                      {isSavingTemplate ? (
                        <>
                          <RefreshCw size={14} className="animate-spin" />
                          <span>جاري الحفظ...</span>
                        </>
                      ) : (
                        <>
                          <Check size={16} />
                          <span>حفظ التعديلات</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Grid: Editor (Left) & WhatsApp Preview (Right) */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
                  gap: '24px',
                  alignItems: 'start',
                }}>
                  {/* Left: Textarea & Helper tags */}
                  <div>
                    {/* Variable insertion bar */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '10px',
                      flexWrap: 'wrap',
                      gap: '8px',
                    }}>
                      <label style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                        نص الرسالة (Message Body):
                      </label>
                      <button
                        type="button"
                        onClick={handleInsertCodeTag}
                        style={{
                          background: 'rgba(245, 190, 24, 0.12)',
                          color: 'var(--gold-primary)',
                          border: '1px solid rgba(245, 190, 24, 0.35)',
                          padding: '4px 10px',
                          borderRadius: '8px',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                        title="إدراج متغير كود التحقق في الرسالة"
                      >
                        <Sparkles size={12} />
                        <span>إدراج رمز الكود: <strong>{'{code}'}</strong></span>
                      </button>
                    </div>

                    {/* Textarea */}
                    <div style={{ position: 'relative' }}>
                      <textarea
                        value={otpTemplate}
                        onChange={(e) => setOtpTemplate(e.target.value)}
                        rows={8}
                        className="admin-input"
                        style={{
                          width: '100%',
                          minHeight: '180px',
                          fontFamily: 'inherit',
                          fontSize: '0.92rem',
                          lineHeight: '1.7',
                          padding: '14px 16px',
                          borderRadius: '12px',
                          resize: 'vertical',
                          borderColor: !otpTemplate.includes('{code}') ? '#ef4444' : 'var(--border-subtle)',
                        }}
                        placeholder="اكتب نص الرسالة هنا، وتأكد من تضمين {code}..."
                      />
                    </div>

                    {/* Warning if {code} is missing */}
                    {!otpTemplate.includes('{code}') ? (
                      <div style={{
                        marginTop: '10px',
                        padding: '8px 12px',
                        background: 'rgba(239, 68, 68, 0.12)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        borderRadius: '8px',
                        color: '#f87171',
                        fontSize: '0.8rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}>
                        <AlertTriangle size={16} />
                        <span>تحذير: الرسالة لا تحتوي على <strong>{'{code}'}</strong>! لن يصل كود التحقق للمستخدم بدون هذا المتغير.</span>
                      </div>
                    ) : (
                      <div style={{
                        marginTop: '10px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '0.78rem',
                        color: 'var(--text-muted)',
                      }}>
                        <span style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <CheckCircle2 size={13} />
                          <span>المتغير <strong>{'{code}'}</strong> مدمج بشكل صحيح</span>
                        </span>
                        <span>{otpTemplate.length} حرف | {otpTemplate.split('\n').length} أسطر</span>
                      </div>
                    )}

                    {/* WhatsApp formatting tips */}
                    <div style={{
                      marginTop: '14px',
                      padding: '10px 14px',
                      background: 'rgba(255, 255, 255, 0.02)',
                      borderRadius: '10px',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.76rem',
                      color: 'var(--text-secondary)',
                      lineHeight: '1.6',
                    }}>
                      <strong style={{ color: 'var(--gold-primary)' }}>💡 تلميحات تنسيق واتساب:</strong>
                      <span style={{ marginRight: '8px' }}>ضع <code>*نص*</code> لجعله <strong>عريضاً</strong></span>
                      <span style={{ marginRight: '8px' }}>• ضع <code>_نص_</code> لجعله <em>مائلاً</em></span>
                      <span style={{ marginRight: '8px' }}>• ضع <code>~نص~</code> لجعله <del>مشطوباً</del></span>
                    </div>
                  </div>

                  {/* Right: Realistic WhatsApp Chat Bubble Preview */}
                  <div>
                    <div style={{
                      fontSize: '0.85rem',
                      fontWeight: 700,
                      color: 'var(--text-secondary)',
                      marginBottom: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Smartphone size={16} color="#25D366" />
                        <span>معاينة حية على واتساب (Live Preview)</span>
                      </span>
                      <span style={{ fontSize: '0.74rem', color: '#25D366' }}>شكل الرسالة في الهاتف</span>
                    </div>

                    {/* WhatsApp Device Container */}
                    <div style={{
                      background: '#0b141a',
                      borderRadius: '16px',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      overflow: 'hidden',
                      boxShadow: '0 12px 30px rgba(0, 0, 0, 0.6)',
                    }}>
                      {/* WhatsApp Chat Top Header */}
                      <div style={{
                        background: '#202c33',
                        padding: '10px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: 'linear-gradient(135deg, #f5be18, #d97706)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#000',
                            fontWeight: 900,
                            fontSize: '0.9rem',
                          }}>
                            🚗
                          </div>
                          <div>
                            <div style={{ color: '#e9edef', fontSize: '0.88rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                              <span>ركنة | Rakna OTP</span>
                              <CheckCircle2 size={13} color="#25D366" />
                            </div>
                            <div style={{ color: '#8696a0', fontSize: '0.72rem' }}>متصل الآن (Online)</div>
                          </div>
                        </div>
                        <div style={{ color: '#8696a0', fontSize: '0.72rem' }}>WhatsApp</div>
                      </div>

                      {/* WhatsApp Chat Body */}
                      <div style={{
                        padding: '16px',
                        minHeight: '200px',
                        background: 'radial-gradient(circle, rgba(17, 27, 33, 0.95) 0%, rgba(11, 20, 26, 0.98) 100%)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                      }}>
                        {/* WhatsApp Message Bubble */}
                        <div style={{
                          alignSelf: 'flex-start',
                          maxWidth: '92%',
                          background: '#005c4b',
                          color: '#e9edef',
                          padding: '12px 14px 8px',
                          borderRadius: '12px 12px 12px 2px',
                          fontSize: '0.86rem',
                          lineHeight: '1.65',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                          position: 'relative',
                        }}>
                          {otpTemplate ? (
                            otpTemplate.replace(/\{code\}/g, '489201')
                          ) : (
                            <span style={{ color: '#8696a0', fontStyle: 'italic' }}>اكتب نص الرسالة في الصندوق المقابل للمعاينة...</span>
                          )}

                          {/* WhatsApp Timestamp & ticks */}
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            gap: '4px',
                            marginTop: '6px',
                            fontSize: '0.68rem',
                            color: '#8696a0',
                          }}>
                            <span>12:45 م</span>
                            <span style={{ color: '#53bdeb', fontWeight: 800 }}>✓✓</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Live Test Dispatcher Box */}
              <div className="kpi-card" style={{ padding: '24px', background: 'rgba(255, 190, 24, 0.03)', border: '1px dashed var(--border-gold)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                  <h4 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
                    <Zap color="#f5be18" size={20} />
                    <span>اختبار بوابة الواتساب الآن (Send Test OTP)</span>
                  </h4>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    المزود النشط: <strong style={{ color: '#25D366' }}>{waConfig.provider}</strong>
                  </span>
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                  أدخل رقم هاتفك مسبوقاً بكود الدولة (مثل +201012345678) للتأكد من وصول كود التحقق لهاتفك فوراً عبر الـ API.
                </p>

                <form onSubmit={handleTestWhatsApp} style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    value={testOtpPhone}
                    onChange={(e) => setTestOtpPhone(e.target.value)}
                    placeholder="+2010XXXXXXXX"
                    className="admin-input"
                    style={{ direction: 'ltr', textAlign: 'right', width: '220px' }}
                    required
                  />
                  <button
                    type="submit"
                    disabled={isTestingWa}
                    style={{
                      background: '#25D366',
                      color: '#000',
                      fontWeight: 800,
                      border: 'none',
                      padding: '11px 20px',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      fontSize: '0.88rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      boxShadow: '0 2px 10px rgba(37, 211, 102, 0.3)',
                    }}
                  >
                    <Play size={16} />
                    <span>{isTestingWa ? 'جاري الإرسال...' : 'إرسال كود OTP تجريبي الآن'}</span>
                  </button>
                </form>

                {testFeedback && (
                  <div style={{
                    marginTop: '14px',
                    padding: '12px 16px',
                    borderRadius: '10px',
                    background: testFeedback.success ? 'rgba(37, 211, 102, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                    border: `1px solid ${testFeedback.success ? 'rgba(37, 211, 102, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                    color: testFeedback.success ? '#34d399' : '#f87171',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                  }}>
                    {testFeedback.success ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                    <span>{testFeedback.message}</span>
                  </div>
                )}
              </div>

              {/* WhatsApp KPIs */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: '16px',
              }}>
                <div className="kpi-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>إجمالي طلبات كود الـ OTP</span>
                    <div style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '10px',
                      background: 'rgba(37, 211, 102, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <MessageSquare color="#25D366" size={20} />
                    </div>
                  </div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#fff', marginTop: '8px' }}>
                    {whatsappMessages.length}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
                    <span>رسائل مسجلة في النظام</span>
                  </div>
                </div>

                <div className="kpi-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>أُرسلت بنجاح عبر API</span>
                    <div style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '10px',
                      background: 'rgba(16, 185, 129, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <CheckCircle2 color="#10b981" size={20} />
                    </div>
                  </div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#10b981', marginTop: '8px' }}>
                    {whatsappMessages.filter((m) => m.status === 'SENT').length}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    <span>تم تسليمها للعميل تلقائياً</span>
                  </div>
                </div>

                <div className="kpi-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>قيد الانتظار / اليدوي</span>
                    <div style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '10px',
                      background: 'rgba(245, 190, 24, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <Clock color="#f5be18" size={20} />
                    </div>
                  </div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#f5be18', marginTop: '8px' }}>
                    {whatsappMessages.filter((m) => m.status === 'QUEUED' || m.status === 'SIMULATED').length}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    <span>متاح إرسالها أو فتحها بـ WhatsApp Web</span>
                  </div>
                </div>
              </div>

              {/* Main Section: Live Outbox Table */}
              <div className="kpi-card" style={{ padding: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                  <div>
                    <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#25D366' }}></span>
                      صندوق صادر رسائل الواتساب (WhatsApp Live Outbox)
                    </h3>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                      سجل لحظي لكل طلب OTP تم عبر التطبيق مع كود التحقق وحالة الإرسال وزر الإرسال الفوري.
                    </p>
                  </div>
                  <button onClick={loadAllData} className="btn-ghost" style={{ fontSize: '0.82rem', gap: '6px' }}>
                    <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
                    <span>تحديث حي</span>
                  </button>
                </div>

                {whatsappMessages.length === 0 ? (
                  <div style={{
                    padding: '48px 24px',
                    textAlign: 'center',
                    background: 'rgba(255,255,255,0.02)',
                    borderRadius: '14px',
                    border: '1px dashed var(--border-subtle)',
                  }}>
                    <MessageSquare size={44} color="#25D366" style={{ margin: '0 auto 14px', opacity: 0.6 }} />
                    <div style={{ color: '#fff', fontWeight: 700, fontSize: '1.05rem' }}>لا توجد رسائل واتساب صادرة حتى الآن</div>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '6px', maxWidth: '420px', margin: '6px auto 0' }}>
                      عندما يقوم أي مستخدم بإدخال رقم هاتفه في التطبيق أو طلب كود تحقق، ستظهر الرسالة هنا مباشرة.
                    </p>
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="admin-table" style={{ width: '100%' }}>
                      <thead>
                        <tr>
                          <th>رقم الهاتف</th>
                          <th>كود التحقق (OTP)</th>
                          <th>وقت الطلب</th>
                          <th>الحالة / المزود</th>
                          <th>معاينة الرسالة</th>
                          <th>الإجراءات السريعة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {whatsappMessages.map((msg) => (
                          <tr key={msg.id}>
                            <td style={{ fontWeight: 800, color: '#fff', direction: 'ltr', textAlign: 'right' }}>
                              {msg.phone}
                            </td>
                            <td>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{
                                  background: 'rgba(245, 190, 24, 0.15)',
                                  color: 'var(--gold-primary)',
                                  padding: '4px 10px',
                                  borderRadius: '8px',
                                  fontFamily: 'monospace',
                                  fontWeight: 800,
                                  fontSize: '1.1rem',
                                  letterSpacing: '2px',
                                  border: '1px solid rgba(245, 190, 24, 0.3)',
                                }}>
                                  {msg.code}
                                </span>
                                <button
                                  onClick={() => handleCopyCode(msg.code)}
                                  title="نسخ الكود"
                                  style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'var(--text-secondary)',
                                    cursor: 'pointer',
                                    padding: '4px',
                                  }}
                                >
                                  <Copy size={16} />
                                </button>
                              </div>
                            </td>
                            <td style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                              {new Date(msg.createdAt).toLocaleTimeString('ar-EG', {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </td>
                            <td>
                              {msg.status === 'SENT' ? (
                                <span className="badge badge-active" style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#34d399' }}>
                                  أُرسل بنجاح ({msg.providerUsed || 'API'})
                                </span>
                              ) : msg.status === 'FAILED' ? (
                                <span
                                  className="badge"
                                  title={msg.errorMessage}
                                  style={{ background: 'rgba(239, 68, 68, 0.2)', color: '#f87171', cursor: 'help' }}
                                >
                                  فشل الإرسال ⚠️
                                </span>
                              ) : (
                                <span className="badge badge-pending" style={{ background: 'rgba(245, 190, 24, 0.2)', color: '#f5be18' }}>
                                  بانتظار الإرسال
                                </span>
                              )}
                            </td>
                            <td style={{ maxWidth: '280px', color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                              <div style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}>
                                {msg.message}
                              </div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <button
                                  onClick={() => handleResendWhatsApp(msg.id)}
                                  title="إعادة إرسال عبر الـ API"
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    background: 'rgba(245, 190, 24, 0.15)',
                                    color: 'var(--gold-primary)',
                                    fontWeight: 700,
                                    border: '1px solid rgba(245, 190, 24, 0.3)',
                                    padding: '7px 12px',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontSize: '0.78rem',
                                  }}
                                >
                                  <RefreshCw size={13} />
                                  <span>إعادة عبر API</span>
                                </button>

                                <button
                                  onClick={() => handleOpenWhatsApp(msg)}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    background: '#25D366',
                                    color: '#000',
                                    fontWeight: 800,
                                    border: 'none',
                                    padding: '7px 13px',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontSize: '0.8rem',
                                    boxShadow: '0 2px 8px rgba(37, 211, 102, 0.25)',
                                  }}
                                >
                                  <ExternalLink size={14} />
                                  <span>فتح في واتساب</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Direct Custom WhatsApp Sender Form */}
              <div className="kpi-card" style={{ padding: '24px' }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <Send color="var(--gold-primary)" size={20} />
                  إرسال رسالة واتساب مخصصة لأي رقم (Direct Dispatcher)
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '18px' }}>
                  يمكنك مراسلة أي عميل أو صاحب سيارة فوراً عبر رابط واتساب مشفر بدون حفظ الرقم في جهات اتصالك.
                </p>

                <form onSubmit={handleSendCustomWhatsApp} style={{ display: 'grid', gridTemplateColumns: '1fr 2fr auto', gap: '14px', alignItems: 'flex-end' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '6px' }}>
                      رقم الهاتف (+20)
                    </label>
                    <input
                      type="text"
                      value={customPhone}
                      onChange={(e) => setCustomPhone(e.target.value)}
                      placeholder="+201012345678"
                      className="admin-input"
                      style={{ direction: 'ltr', textAlign: 'right' }}
                      required
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '6px' }}>
                      نص الرسالة
                    </label>
                    <input
                      type="text"
                      value={customText}
                      onChange={(e) => setCustomText(e.target.value)}
                      placeholder="مرحباً، تنبيه بخصوص سيارتك في ركنة..."
                      className="admin-input"
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={customSending}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      background: 'var(--gold-primary)',
                      color: '#000',
                      fontWeight: 800,
                      border: 'none',
                      padding: '12px 20px',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      fontSize: '0.88rem',
                      height: '42px',
                    }}
                  >
                    <Send size={16} />
                    <span>إرسال واتساب</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              TAB: LIVE CUSTOMER SUPPORT CHAT (خدمة العملاء والدعم الفني)
              ═══════════════════════════════════════════════════════════════════ */}
          {currentTab === 'support' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Header Card */}
              <div className="kpi-card gold-glow-border fade-in" style={{ padding: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      background: 'rgba(56, 189, 248, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <Headphones color="#38bdf8" size={24} />
                    </div>
                    <div>
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                        مركز تذاكر الدعم الفني وخدمة العملاء
                      </h3>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px', margin: 0 }}>
                        متابعة ومراجعة تذاكر واستفسارات المستخدمين والتواصل المباشر معهم عبر الواتساب والبريد الإلكتروني.
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      onClick={() => loadSupportThreads()}
                      className="btn-ghost"
                      style={{ fontSize: '0.82rem', gap: '6px' }}
                    >
                      <RefreshCw size={14} className={isLoadingSupportMsgs ? 'animate-spin' : ''} />
                      <span>تحديث فوري</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Two-Pane Support Desk */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: '320px 1fr',
                gap: '20px',
                minHeight: '620px',
                alignItems: 'stretch',
              }}>
                {/* Right Pane: Users / Conversations List */}
                <div className="kpi-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ position: 'relative' }}>
                    <Search size={16} style={{ position: 'absolute', right: '12px', top: '12px', color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      value={supportSearch}
                      onChange={(e) => setSupportSearch(e.target.value)}
                      placeholder="بحث بالاسم أو الهاتف..."
                      className="admin-input"
                      style={{ paddingRight: '36px', fontSize: '0.82rem' }}
                    />
                  </div>

                  {/* Filter Tabs: All, Open, Closed */}
                  <div style={{ display: 'flex', gap: '6px', background: 'rgba(255,255,255,0.03)', padding: '4px', borderRadius: '10px' }}>
                    {[
                      { id: 'ALL', label: 'الكل', count: supportThreads.length },
                      { id: 'OPEN', label: 'النشطة 🟢', count: supportThreads.filter(t => t.ticketStatus !== 'CLOSED').length },
                      { id: 'CLOSED', label: 'المغلقة 🔒', count: supportThreads.filter(t => t.ticketStatus === 'CLOSED').length },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSupportFilter(tab.id)}
                        style={{
                          flex: 1,
                          padding: '6px 4px',
                          borderRadius: '8px',
                          border: 'none',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          background: supportFilter === tab.id ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
                          color: supportFilter === tab.id ? '#38bdf8' : 'var(--text-muted)',
                          transition: 'all 0.15s ease',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {tab.label} ({tab.count})
                      </button>
                    ))}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', maxHeight: '500px' }}>
                    {supportThreads
                      .filter(t => {
                        const matchesSearch = !supportSearch || t.phone.includes(supportSearch) || (t.userName && t.userName.includes(supportSearch));
                        const matchesFilter =
                          supportFilter === 'ALL' ||
                          (supportFilter === 'OPEN' && t.ticketStatus !== 'CLOSED') ||
                          (supportFilter === 'CLOSED' && t.ticketStatus === 'CLOSED');
                        return matchesSearch && matchesFilter;
                      }).length === 0 ? (
                      <div style={{ padding: '30px 10px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                        لا توجد محادثات تطابق هذا التصفية
                      </div>
                    ) : (
                      supportThreads
                        .filter(t => {
                          const matchesSearch = !supportSearch || t.phone.includes(supportSearch) || (t.userName && t.userName.includes(supportSearch));
                          const matchesFilter =
                            supportFilter === 'ALL' ||
                            (supportFilter === 'OPEN' && t.ticketStatus !== 'CLOSED') ||
                            (supportFilter === 'CLOSED' && t.ticketStatus === 'CLOSED');
                          return matchesSearch && matchesFilter;
                        })
                        .map((thread) => {
                          const isSelected = selectedSupportTicket
                            ? (selectedSupportTicket.ticketId === thread.ticketId)
                            : (selectedSupportUserId === thread.userId);
                          const isThreadClosed = thread.ticketStatus === 'CLOSED';

                          const parsed = parseTicketContent(thread.lastMessage);

                          return (
                            <div
                              key={thread.ticketId || thread.userId}
                              onClick={() => handleSelectSupportThread(thread)}
                              style={{
                                padding: '12px 14px',
                                borderRadius: '12px',
                                background: isSelected ? 'rgba(56, 189, 248, 0.12)' : 'rgba(255, 255, 255, 0.02)',
                                border: isSelected ? '1px solid rgba(56, 189, 248, 0.4)' : '1px solid var(--border-subtle)',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                                opacity: isThreadClosed && !isSelected ? 0.75 : 1,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                <span style={{ fontWeight: 800, fontSize: '0.88rem', color: isSelected ? '#38bdf8' : '#fff' }}>
                                  {thread.userName || 'مستخدم ركنة'}
                                </span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  {isThreadClosed ? (
                                    <span style={{
                                      fontSize: '0.64rem',
                                      color: '#f87171',
                                      background: 'rgba(239, 68, 68, 0.15)',
                                      border: '1px solid rgba(239, 68, 68, 0.3)',
                                      padding: '1px 6px',
                                      borderRadius: '6px',
                                      fontWeight: 800,
                                    }}>
                                      🔒 مغلقة
                                    </span>
                                  ) : (
                                    <span style={{
                                      fontSize: '0.64rem',
                                      color: '#34d399',
                                      background: 'rgba(16, 185, 129, 0.15)',
                                      border: '1px solid rgba(16, 185, 129, 0.3)',
                                      padding: '1px 6px',
                                      borderRadius: '6px',
                                      fontWeight: 800,
                                    }}>
                                      🟢 نشطة
                                    </span>
                                  )}
                                  {thread.unreadCount > 0 && (
                                    <span style={{
                                      background: '#38bdf8',
                                      color: '#000',
                                      fontSize: '0.68rem',
                                      fontWeight: 900,
                                      padding: '2px 6px',
                                      borderRadius: '10px',
                                    }}>
                                      {thread.unreadCount} جديد
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--gold-primary)', direction: 'ltr', textAlign: 'right', fontWeight: 600 }}>
                                {thread.phone}
                              </div>
                              {parsed.problemType && (
                                <div style={{
                                  fontSize: '0.72rem',
                                  color: '#38bdf8',
                                  fontWeight: 700,
                                  marginTop: '4px',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}>
                                  📌 {parsed.problemType}
                                </div>
                              )}
                              <div style={{
                                fontSize: '0.74rem',
                                color: 'var(--text-secondary)',
                                marginTop: '4px',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}>
                                {parsed.description || thread.lastMessage}
                              </div>
                              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '4px', textAlign: 'left' }}>
                                {new Date(thread.lastMessageTime).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>

                {/* Left Pane: Active Chat Conversation */}
                <div className="kpi-card" style={{ padding: '0', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                  {selectedSupportUser ? (
                    <>
                      {/* Ticket Header Bar */}
                      {(() => {
                        const isClosed = selectedSupportTicket?.ticketStatus === 'CLOSED' || selectedSupportTicket?.status === 'CLOSED';
                        const firstUserMsg = supportMessages.find(m => m.senderType === 'USER');
                        const ticketData = parseTicketContent(firstUserMsg?.content || selectedSupportTicket?.lastMessage || '');
                        const targetPhone = ticketData.phone || selectedSupportUser.phone || '';
                        const targetEmail = ticketData.email || selectedSupportUser.email || '';
                        const cleanPhone = targetPhone.replace(/\D/g, '');

                        const handleOpenWhatsApp = () => {
                          if (!cleanPhone) {
                            showToast('⚠️ لا يوجد رقم هاتف صالح للواتساب');
                            return;
                          }
                          const greeting = encodeURIComponent(
                            `مرحباً بك أ/ ${selectedSupportUser.name || 'العميل'}، معك فريق خدمة العملاء والدعم الفني لتطبيق ركنة بخصوص طلبك (${ticketData.problemType || 'الدعم الفني'}). كيف يمكننا مساعدتك؟`
                          );
                          window.open(`https://wa.me/${cleanPhone}?text=${greeting}`, '_blank');
                        };

                        const handleOpenEmail = () => {
                          if (!targetEmail) {
                            showToast('⚠️ لا يوجد بريد إلكتروني مسجل لهذه التذكرة');
                            return;
                          }
                          const subject = encodeURIComponent(`فريق الدعم الفني - تطبيق ركنة [تذكرة: ${ticketData.problemType || 'استفسار'}]`);
                          const body = encodeURIComponent(
                            `مرحباً أ/ ${selectedSupportUser.name || 'العميل'}،\n\nتواصل معك فريق الدعم الفني لتطبيق ركنة بخصوص طلبك:\n"${ticketData.description || ''}"\n\n`
                          );
                          window.open(`mailto:${targetEmail}?subject=${subject}&body=${body}`, '_blank');
                        };

                        const handleCopyTicketInfo = () => {
                          const text = [
                            `👤 العميل: ${selectedSupportUser.name || 'غير محدد'}`,
                            `📱 الهاتف (واتساب): ${targetPhone}`,
                            targetEmail ? `✉️ البريد: ${targetEmail}` : '',
                            ticketData.problemType ? `📌 نوع المشكلة: ${ticketData.problemType}` : '',
                            ticketData.description ? `📝 تفاصيل المشكلة:\n${ticketData.description}` : '',
                          ].filter(Boolean).join('\n');

                          if (navigator.clipboard) {
                            navigator.clipboard.writeText(text);
                            showToast('تم نسخ كافة بيانات العميل والتذكرة بنجاح 📋');
                          }
                        };

                        return (
                          <div style={{
                            padding: '16px 20px',
                            background: 'rgba(255, 255, 255, 0.03)',
                            borderBottom: '1px solid var(--border-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '10px',
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                              <div style={{
                                width: '40px',
                                height: '40px',
                                borderRadius: '50%',
                                background: isClosed
                                  ? 'linear-gradient(135deg, #64748b, #475569)'
                                  : 'linear-gradient(135deg, #38bdf8, #0284c7)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 900,
                                color: isClosed ? '#fff' : '#000',
                              }}>
                                {selectedSupportUser.name ? selectedSupportUser.name.charAt(0) : 'U'}
                              </div>
                              <div>
                                <div style={{ fontWeight: 800, fontSize: '1rem', color: '#fff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <span>{selectedSupportUser.name || 'مستخدم ركنة'}</span>
                                  {isClosed ? (
                                    <span style={{
                                      fontSize: '0.72rem',
                                      color: '#f87171',
                                      background: 'rgba(239, 68, 68, 0.15)',
                                      border: '1px solid rgba(239, 68, 68, 0.3)',
                                      padding: '2px 8px',
                                      borderRadius: '10px',
                                      fontWeight: 800,
                                    }}>
                                      🔒 تذكرة مغلقة ومؤرشفة
                                    </span>
                                  ) : (
                                    <span style={{
                                      fontSize: '0.72rem',
                                      color: '#34d399',
                                      background: 'rgba(16, 185, 129, 0.15)',
                                      border: '1px solid rgba(16, 185, 129, 0.3)',
                                      padding: '2px 8px',
                                      borderRadius: '10px',
                                      fontWeight: 800,
                                    }}>
                                      🟢 تذكرة نشطة قيد المتابعة
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', direction: 'ltr', textAlign: 'right' }}>
                                  {targetPhone} {selectedSupportUser.cars && selectedSupportUser.cars.length > 0 && `• ${selectedSupportUser.cars.map(c => `${c.brand} ${c.model}`).join(', ')}`}
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              {/* زر واتساب */}
                              <button
                                type="button"
                                onClick={handleOpenWhatsApp}
                                style={{
                                  fontSize: '0.78rem',
                                  gap: '6px',
                                  color: '#25D366',
                                  background: 'rgba(37, 211, 102, 0.12)',
                                  border: '1px solid rgba(37, 211, 102, 0.35)',
                                  padding: '7px 12px',
                                  borderRadius: '8px',
                                  cursor: 'pointer',
                                  fontWeight: 700,
                                  display: 'flex',
                                  alignItems: 'center',
                                  transition: 'all 0.15s ease',
                                }}
                                title="فتح محادثة واتساب مع العميل"
                              >
                                <MessageSquare size={14} />
                                <span>محادثة واتساب</span>
                              </button>

                              {/* زر البريد الإلكتروني */}
                              {targetEmail && (
                                <button
                                  type="button"
                                  onClick={handleOpenEmail}
                                  style={{
                                    fontSize: '0.78rem',
                                    gap: '6px',
                                    color: '#38bdf8',
                                    background: 'rgba(56, 189, 248, 0.12)',
                                    border: '1px solid rgba(56, 189, 248, 0.35)',
                                    padding: '7px 12px',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontWeight: 700,
                                    display: 'flex',
                                    alignItems: 'center',
                                    transition: 'all 0.15s ease',
                                  }}
                                  title="إرسال بريد إلكتروني للعميل"
                                >
                                  <Mail size={14} />
                                  <span>إرسال إيميل</span>
                                </button>
                              )}

                              {/* زر نسخ البيانات */}
                              <button
                                type="button"
                                onClick={handleCopyTicketInfo}
                                className="btn-ghost"
                                style={{ fontSize: '0.78rem', gap: '6px', color: 'var(--text-secondary)', padding: '7px 10px' }}
                                title="نسخ بيانات التواصل والتذكرة"
                              >
                                <Copy size={14} />
                                <span>نسخ البيانات</span>
                              </button>

                              {/* زر حل وإغلاق التذكرة */}
                              {!isClosed ? (
                                <button
                                  type="button"
                                  onClick={handleCloseSupportThread}
                                  disabled={isClosingThread}
                                  style={{
                                    background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.2) 0%, rgba(185, 28, 28, 0.3) 100%)',
                                    color: '#fca5a5',
                                    border: '1px solid rgba(239, 68, 68, 0.45)',
                                    padding: '7px 14px',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontSize: '0.78rem',
                                    fontWeight: 800,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    transition: 'all 0.2s',
                                    boxShadow: '0 2px 8px rgba(239, 68, 68, 0.2)',
                                  }}
                                  title="حل وأرشفة هذه التذكرة"
                                >
                                  <Lock size={14} />
                                  <span>{isClosingThread ? 'جاري الإغلاق...' : 'حل وإغلاق التذكرة 🔒'}</span>
                                </button>
                              ) : (
                                <div style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  color: '#fca5a5',
                                  fontSize: '0.76rem',
                                  background: 'rgba(239, 68, 68, 0.1)',
                                  border: '1px solid rgba(239, 68, 68, 0.25)',
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  fontWeight: 700,
                                }}>
                                  <Lock size={13} />
                                  <span>مغلقة ومحلولة بواسطة {selectedSupportTicket?.closedBy || 'الدعم'}</span>
                                </div>
                              )}

                              {/* زر حظر الحساب */}
                              <button
                                type="button"
                                onClick={() => handleToggleUserBlock(selectedSupportUser.id)}
                                style={{
                                  background: selectedSupportUser.isBlocked ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                  color: selectedSupportUser.isBlocked ? '#34d399' : '#f87171',
                                  border: '1px solid rgba(255,255,255,0.1)',
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  cursor: 'pointer',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                }}
                              >
                                {selectedSupportUser.isBlocked ? 'فك الحظر' : 'حظر الحساب'}
                              </button>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Messages Flow Area */}
                      <div style={{
                        flex: 1,
                        padding: '20px',
                        overflowY: 'auto',
                        maxHeight: '440px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '14px',
                        background: 'radial-gradient(circle, rgba(14, 19, 29, 0.95) 0%, rgba(7, 9, 14, 0.98) 100%)',
                      }}>
                        {supportMessages.length === 0 ? (
                          <div style={{ textAlign: 'center', color: 'var(--text-muted)', margin: 'auto' }}>
                            لا توجد رسائل سابقة في هذه التذكرة
                          </div>
                        ) : (
                          supportMessages.map((msg) => {
                            const isSupport = msg.senderType === 'SUPPORT';
                            const parsed = parseTicketContent(msg.content);

                            // إذا كانت رسالة من العميل وبصيغة تذكرة منظمة، نعرض بطاقة التذكرة المتكاملة
                            if (!isSupport && parsed.isStructured) {
                              return (
                                <div
                                  key={msg.id}
                                  style={{
                                    background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.9) 100%)',
                                    border: '1px solid rgba(56, 189, 248, 0.35)',
                                    borderRadius: '16px',
                                    padding: '18px 22px',
                                    boxShadow: '0 4px 20px rgba(0, 0, 0, 0.4)',
                                    color: '#fff',
                                    maxWidth: '94%',
                                    alignSelf: 'center',
                                    width: '100%',
                                  }}
                                >
                                  {/* Card Header */}
                                  <div style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    flexWrap: 'wrap',
                                    gap: '8px',
                                    borderBottom: '1px solid rgba(255,255,255,0.08)',
                                    paddingBottom: '12px',
                                    marginBottom: '14px',
                                  }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <span style={{
                                        background: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)',
                                        color: '#000',
                                        fontWeight: 800,
                                        fontSize: '0.78rem',
                                        padding: '3px 10px',
                                        borderRadius: '8px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                      }}>
                                        <span>📌 نوع المشكلة:</span>
                                        <span>{parsed.problemType || 'طلب دعم فني'}</span>
                                      </span>
                                      <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                        مقدم الطلب: <strong style={{ color: '#fff' }}>{selectedSupportUser.name || 'مستخدم ركنة'}</strong>
                                      </span>
                                    </div>
                                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                      {new Date(msg.createdAt).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}
                                    </span>
                                  </div>

                                  {/* Contact Info Quick Badges */}
                                  <div style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: '12px',
                                    background: 'rgba(0,0,0,0.25)',
                                    padding: '10px 14px',
                                    borderRadius: '10px',
                                    marginBottom: '16px',
                                    border: '1px solid rgba(255,255,255,0.05)',
                                  }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
                                      <span style={{ color: 'var(--text-muted)' }}>📱 هاتف واتساب:</span>
                                      <span style={{ color: '#25D366', fontWeight: 700, direction: 'ltr' }}>
                                        {parsed.phone || selectedSupportUser.phone}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => window.open(`https://wa.me/${(parsed.phone || selectedSupportUser.phone || '').replace(/\D/g, '')}`, '_blank')}
                                        style={{
                                          background: 'rgba(37, 211, 102, 0.2)',
                                          color: '#25D366',
                                          border: 'none',
                                          padding: '2px 8px',
                                          borderRadius: '6px',
                                          cursor: 'pointer',
                                          fontSize: '0.72rem',
                                          fontWeight: 700,
                                        }}
                                      >
                                        مراسلة واتساب
                                      </button>
                                    </div>

                                    {(parsed.email || selectedSupportUser.email) && (
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
                                        <span style={{ color: 'var(--text-muted)' }}>✉️ البريد:</span>
                                        <span style={{ color: '#38bdf8', fontWeight: 600 }}>
                                          {parsed.email || selectedSupportUser.email}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => window.open(`mailto:${parsed.email || selectedSupportUser.email}`, '_blank')}
                                          style={{
                                            background: 'rgba(56, 189, 248, 0.2)',
                                            color: '#38bdf8',
                                            border: 'none',
                                            padding: '2px 8px',
                                            borderRadius: '6px',
                                            cursor: 'pointer',
                                            fontSize: '0.72rem',
                                            fontWeight: 700,
                                          }}
                                        >
                                          إرسال إيميل
                                        </button>
                                      </div>
                                    )}

                                    {selectedSupportUser.cars && selectedSupportUser.cars.length > 0 && (
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
                                        <span style={{ color: 'var(--text-muted)' }}>🚗 المركبة:</span>
                                        <span style={{ color: 'var(--gold-primary)', fontWeight: 600 }}>
                                          {selectedSupportUser.cars.map(c => `${c.brand} ${c.model}`).join(', ')}
                                        </span>
                                      </div>
                                    )}
                                  </div>

                                  {/* Description Body */}
                                  <div>
                                    <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--gold-primary)', marginBottom: '8px' }}>
                                      📝 تفاصيل وشرح المشكلة:
                                    </div>
                                    <div style={{
                                      background: 'rgba(0, 0, 0, 0.35)',
                                      padding: '14px 16px',
                                      borderRadius: '10px',
                                      fontSize: '0.92rem',
                                      lineHeight: 1.7,
                                      color: '#f8fafc',
                                      whiteSpace: 'pre-wrap',
                                      wordBreak: 'break-word',
                                      border: '1px solid rgba(255,255,255,0.06)',
                                    }}>
                                      {parsed.description || msg.content}
                                    </div>
                                  </div>

                                  {msg.imageUrl && (
                                    <div style={{ marginTop: '14px' }}>
                                      <a
                                        href={resolveProductImageUrl(msg.imageUrl)}
                                        target="_blank"
                                        rel="noreferrer"
                                        title="انقر لفتح المرفق بالحجم الكامل"
                                        style={{ display: 'inline-block' }}
                                      >
                                        <img
                                          src={resolveProductImageUrl(msg.imageUrl)}
                                          alt="Ticket attachment"
                                          style={{
                                            maxWidth: '300px',
                                            maxHeight: '200px',
                                            borderRadius: '8px',
                                            cursor: 'pointer',
                                            border: '1px solid rgba(255,255,255,0.1)',
                                            display: 'block',
                                            objectFit: 'cover'
                                          }}
                                        />
                                      </a>
                                    </div>
                                  )}
                                </div>
                              );
                            }

                            // رسائل الدعم الفني / الملاحظات
                            return (
                              <div
                                key={msg.id}
                                style={{
                                  alignSelf: isSupport ? 'flex-start' : 'flex-end',
                                  maxWidth: isSupport ? '85%' : '75%',
                                  background: isSupport
                                    ? 'linear-gradient(135deg, rgba(56, 189, 248, 0.18) 0%, rgba(2, 132, 199, 0.18) 100%)'
                                    : 'rgba(255, 255, 255, 0.08)',
                                  border: isSupport ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid rgba(255, 255, 255, 0.1)',
                                  color: '#fff',
                                  padding: '12px 16px',
                                  borderRadius: isSupport ? '14px 14px 14px 2px' : '14px 14px 2px 14px',
                                  fontSize: '0.88rem',
                                  lineHeight: 1.6,
                                  boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                                }}
                              >
                                <div style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 800,
                                  color: isSupport ? '#38bdf8' : 'var(--gold-primary)',
                                  marginBottom: '6px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                }}>
                                  {isSupport ? (
                                    <>
                                      <Headphones size={13} />
                                      <span>ملاحظة / رد الدعم الفني (ركنة)</span>
                                    </>
                                  ) : (
                                    <span>👤 العميل</span>
                                  )}
                                  <span style={{ marginRight: 'auto', color: 'var(--text-muted)', fontWeight: 500, fontSize: '0.68rem' }}>
                                    {new Date(msg.createdAt).toLocaleString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                </div>
                                <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                                  {msg.content}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Bottom Reply Area: Locked Banner when closed, or Actions Bar when open */}
                      {(selectedSupportTicket?.ticketStatus === 'CLOSED' || selectedSupportTicket?.status === 'CLOSED') ? (
                        <div style={{
                          padding: '18px 24px',
                          background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(15, 23, 42, 0.85) 100%)',
                          borderTop: '1px solid rgba(239, 68, 68, 0.25)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '16px',
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                            <div style={{
                              width: '40px',
                              height: '40px',
                              borderRadius: '10px',
                              background: 'rgba(239, 68, 68, 0.18)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              flexShrink: 0,
                            }}>
                              <Lock size={20} color="#f87171" />
                            </div>
                            <div>
                              <div style={{ fontWeight: 800, color: '#fca5a5', fontSize: '0.9rem' }}>
                                هذه التذكرة مغلقة ومؤرشفة للقراءة فقط 🔒
                              </div>
                              <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginTop: '3px', lineHeight: 1.5 }}>
                                تم حل وإغلاق هذه التذكرة وحفظها في الأرشيف للرجوع إليها في أي وقت.
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          {/* Dedicated Quick Action Banner */}
                          {(() => {
                            const firstUserMsg = supportMessages.find(m => m.senderType === 'USER');
                            const ticketData = parseTicketContent(firstUserMsg?.content || selectedSupportTicket?.lastMessage || '');
                            const targetPhone = ticketData.phone || selectedSupportUser.phone || '';
                            const targetEmail = ticketData.email || selectedSupportUser.email || '';
                            const cleanPhone = targetPhone.replace(/\D/g, '');

                            const handleOpenWhatsApp = () => {
                              if (!cleanPhone) {
                                showToast('⚠️ لا يوجد رقم هاتف صالح للواتساب');
                                return;
                              }
                              const greeting = encodeURIComponent(
                                `مرحباً بك أ/ ${selectedSupportUser.name || 'العميل'}، معك فريق خدمة العملاء والدعم الفني لتطبيق ركنة بخصوص طلبك (${ticketData.problemType || 'الدعم الفني'}). كيف يمكننا مساعدتك؟`
                              );
                              window.open(`https://wa.me/${cleanPhone}?text=${greeting}`, '_blank');
                            };

                            const handleOpenEmail = () => {
                              if (!targetEmail) {
                                showToast('⚠️ لا يوجد بريد إلكتروني مسجل لهذه التذكرة');
                                return;
                              }
                              const subject = encodeURIComponent(`فريق الدعم الفني - تطبيق ركنة [تذكرة: ${ticketData.problemType || 'استفسار'}]`);
                              const body = encodeURIComponent(
                                `مرحباً أ/ ${selectedSupportUser.name || 'العميل'}،\n\nتواصل معك فريق الدعم الفني لتطبيق ركنة بخصوص طلبك:\n"${ticketData.description || ''}"\n\n`
                              );
                              window.open(`mailto:${targetEmail}?subject=${subject}&body=${body}`, '_blank');
                            };

                            return (
                              <div style={{
                                padding: '12px 20px',
                                background: 'rgba(255, 255, 255, 0.02)',
                                borderTop: '1px solid var(--border-subtle)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: '12px',
                              }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    onClick={handleOpenWhatsApp}
                                    style={{
                                      background: 'linear-gradient(135deg, #25D366 0%, #128C7E 100%)',
                                      color: '#fff',
                                      fontWeight: 800,
                                      border: 'none',
                                      padding: '9px 18px',
                                      borderRadius: '10px',
                                      cursor: 'pointer',
                                      fontSize: '0.84rem',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '8px',
                                      boxShadow: '0 2px 10px rgba(37, 211, 102, 0.3)',
                                    }}
                                  >
                                    <MessageSquare size={15} />
                                    <span>الرد والتواصل عبر واتساب</span>
                                  </button>

                                  {targetEmail && (
                                    <button
                                      type="button"
                                      onClick={handleOpenEmail}
                                      style={{
                                        background: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)',
                                        color: '#000',
                                        fontWeight: 800,
                                        border: 'none',
                                        padding: '9px 18px',
                                        borderRadius: '10px',
                                        cursor: 'pointer',
                                        fontSize: '0.84rem',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '8px',
                                        boxShadow: '0 2px 10px rgba(56, 189, 248, 0.3)',
                                      }}
                                    >
                                      <Mail size={15} />
                                      <span>الرد عبر البريد الإلكتروني</span>
                                    </button>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  onClick={handleCloseSupportThread}
                                  disabled={isClosingThread}
                                  style={{
                                    background: 'rgba(239, 68, 68, 0.15)',
                                    color: '#fca5a5',
                                    border: '1px solid rgba(239, 68, 68, 0.35)',
                                    padding: '8px 14px',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontSize: '0.78rem',
                                    fontWeight: 700,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                  }}
                                >
                                  <Lock size={13} />
                                  <span>{isClosingThread ? 'جاري الإغلاق...' : 'تم الحل وإغلاق التذكرة 🔒'}</span>
                                </button>
                              </div>
                            );
                          })()}

                          {/* Record Internal Note / History Form */}
                          <form
                            onSubmit={handleSendSupportReply}
                            style={{
                              padding: '10px 16px',
                              background: 'rgba(0, 0, 0, 0.25)',
                              borderTop: '1px solid var(--border-subtle)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                            }}
                          >
                            <input
                              type="text"
                              value={supportReplyText}
                              onChange={(e) => setSupportReplyText(e.target.value)}
                              placeholder="سجّل ملاحظة أو تحديث في سجل التذكرة (مثل: تم التواصل مع العميل وحل المشكلة)..."
                              className="admin-input"
                              style={{ flex: 1, padding: '10px 14px', fontSize: '0.82rem' }}
                            />
                            <button
                              type="submit"
                              disabled={isSendingReply || !supportReplyText.trim()}
                              style={{
                                background: 'rgba(255, 255, 255, 0.08)',
                                color: '#fff',
                                fontWeight: 700,
                                border: '1px solid rgba(255, 255, 255, 0.15)',
                                padding: '9px 16px',
                                borderRadius: '8px',
                                cursor: 'pointer',
                                fontSize: '0.8rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                              }}
                            >
                              {isSendingReply ? (
                                <RefreshCw size={14} className="animate-spin" />
                              ) : (
                                <Send size={14} />
                              )}
                              <span>تسجيل في السجل</span>
                            </button>
                          </form>
                        </>
                      )}
                    </>
                  ) : (
                    <div style={{ margin: 'auto', textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                      <Headphones size={48} color="#38bdf8" style={{ margin: '0 auto 16px', opacity: 0.5 }} />
                      <div style={{ color: '#fff', fontSize: '1.1rem', fontWeight: 800 }}>اختر عميلاً من القائمة لبدء المحادثة</div>
                      <p style={{ fontSize: '0.82rem', marginTop: '6px' }}>
                        ستظهر جميع رسائل الدعم الفني الواردة من مستخدمي التطبيق هنا فوراً.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              TAB: ABUSE REPORTS & CHAT MODERATION (بلاغات المحادثات والرقابة)
              ═══════════════════════════════════════════════════════════════════ */}
          {currentTab === 'abuse' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Header Card */}
              <div className="kpi-card gold-glow-border fade-in" style={{ padding: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      background: 'rgba(239, 68, 68, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <ShieldAlert color="#ef4444" size={24} />
                    </div>
                    <div>
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                        سجل بلاغات المحادثات والرقابة الأخلاقية (Chat Abuse Moderation)
                      </h3>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px', margin: 0 }}>
                        فحص وتدقيق المحادثات المبلّغ عنها لوجود ألفاظ خارجة، صور غير لائقة، أو تعدي للحدود والخصوصية.
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={loadAbuseReports}
                    className="btn-ghost"
                    style={{ fontSize: '0.82rem', gap: '6px' }}
                  >
                    <RefreshCw size={14} />
                    <span>تحديث البلاغات</span>
                  </button>
                </div>
              </div>

              {/* KPIs Row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                <div className="kpi-card">
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>إجمالي البلاغات المسجلة</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#fff', marginTop: '6px' }}>{abuseReports.length}</div>
                </div>
                <div className="kpi-card" style={{ borderColor: 'rgba(239, 68, 68, 0.4)' }}>
                  <div style={{ fontSize: '0.8rem', color: '#f87171', fontWeight: 600 }}>بانتظار المراجعة الفورية 🚨</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#ef4444', marginTop: '6px' }}>{pendingAbuseCount}</div>
                </div>
                <div className="kpi-card">
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>بلاغات ألفاظ خارجة 🤬</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--gold-primary)', marginTop: '6px' }}>
                    {abuseReports.filter(r => r.reason === 'PROFANITY').length}
                  </div>
                </div>
                <div className="kpi-card">
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>بلاغات صور غير لائقة 🚫</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#38bdf8', marginTop: '6px' }}>
                    {abuseReports.filter(r => r.reason === 'INAPPROPRIATE_IMAGE').length}
                  </div>
                </div>
              </div>

              {/* Filter Tabs */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {[
                  { id: 'ALL', label: 'جميع البلاغات' },
                  { id: 'PENDING', label: 'قيد المراجعة 🚨' },
                  { id: 'RESOLVED', label: 'تم اتخاذ إجراء 🔒' },
                  { id: 'DISMISSED', label: 'تم التجاهل ✓' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setAbuseFilter(f.id)}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-subtle)',
                      background: abuseFilter === f.id ? 'var(--gold-primary)' : 'rgba(255,255,255,0.03)',
                      color: abuseFilter === f.id ? '#000' : 'var(--text-secondary)',
                      fontWeight: 700,
                      cursor: 'pointer',
                      fontSize: '0.82rem',
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Reports Table */}
              <div className="kpi-card" style={{ padding: '20px' }}>
                {abuseReports.length === 0 ? (
                  <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <ShieldCheck size={44} color="#10b981" style={{ margin: '0 auto 12px' }} />
                    <div style={{ color: '#fff', fontWeight: 700, fontSize: '1rem' }}>لا توجد بلاغات مسجلة في هذا التصنيف</div>
                    <p style={{ fontSize: '0.82rem', marginTop: '4px' }}>جميع المحادثات بين العملاء تتبع إرشادات الأمان والخصوصية.</p>
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="admin-table" style={{ width: '100%' }}>
                      <thead>
                        <tr>
                          <th>المركبة والـ Tag</th>
                          <th>مقدّم البلاغ</th>
                          <th>نوع المخالفة</th>
                          <th>تفاصيل الشكوى</th>
                          <th>الوقت</th>
                          <th>الحالة</th>
                          <th>الإجراء</th>
                        </tr>
                      </thead>
                      <tbody>
                        {abuseReports
                          .filter(r => abuseFilter === 'ALL' || r.status === abuseFilter)
                          .map((rep) => {
                            let reasonBadge = { text: 'تعدي للحدود', bg: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' };
                            if (rep.reason === 'PROFANITY') {
                              reasonBadge = { text: 'ألفاظ خارجة 🤬', bg: 'rgba(239, 68, 68, 0.15)', color: '#f87171' };
                            } else if (rep.reason === 'INAPPROPRIATE_IMAGE') {
                              reasonBadge = { text: 'صورة غير لائقة 🚫', bg: 'rgba(168, 85, 247, 0.15)', color: '#c084fc' };
                            } else if (rep.reason === 'HARASSMENT') {
                              reasonBadge = { text: 'مضايقة وتهديد ⚠️', bg: 'rgba(239, 68, 68, 0.15)', color: '#f87171' };
                            }

                            return (
                              <tr key={rep.id}>
                                <td>
                                  <div style={{ fontWeight: 800, color: '#fff' }}>{rep.carInfo.brand} {rep.carInfo.model}</div>
                                  <div style={{ fontSize: '0.75rem', color: 'var(--gold-primary)' }}>{rep.carInfo.tagCode}</div>
                                </td>
                                <td>
                                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: rep.reporterType === 'OWNER' ? 'var(--gold-primary)' : '#38bdf8' }}>
                                    {rep.reporterType === 'OWNER' ? 'صاحب السيارة' : 'مُبلّغ مجهول (ماسح الـ Tag)'}
                                  </span>
                                </td>
                                <td>
                                  <span style={{
                                    background: reasonBadge.bg,
                                    color: reasonBadge.color,
                                    padding: '4px 8px',
                                    borderRadius: '8px',
                                    fontSize: '0.75rem',
                                    fontWeight: 800,
                                    display: 'inline-flex',
                                  }}>
                                    {reasonBadge.text}
                                  </span>
                                </td>
                                <td style={{ maxWidth: '240px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                                  {rep.details || 'بدون تفاصيل إضافية'}
                                </td>
                                <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                  {new Date(rep.createdAt).toLocaleDateString('ar-EG')} {new Date(rep.createdAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                                </td>
                                <td>
                                  {rep.status === 'PENDING' && (
                                    <span style={{ background: 'rgba(239, 68, 68, 0.2)', color: '#f87171', padding: '3px 8px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 800 }}>
                                      قيد المراجعة 🚨
                                    </span>
                                  )}
                                  {rep.status === 'RESOLVED' && (
                                    <span style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#34d399', padding: '3px 8px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 800 }}>
                                      تم اتخاذ إجراء 🔒
                                    </span>
                                  )}
                                  {rep.status === 'DISMISSED' && (
                                    <span style={{ background: 'rgba(255, 255, 255, 0.08)', color: 'var(--text-muted)', padding: '3px 8px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 800 }}>
                                      تم التجاهل ✓
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <button
                                    onClick={() => handleOpenReportDetails(rep.id)}
                                    style={{
                                      background: 'linear-gradient(135deg, #f5be18 0%, #e5aa09 100%)',
                                      color: '#000',
                                      fontWeight: 800,
                                      border: 'none',
                                      padding: '7px 14px',
                                      borderRadius: '8px',
                                      cursor: 'pointer',
                                      fontSize: '0.8rem',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '6px',
                                    }}
                                  >
                                    <Eye size={14} />
                                    <span>فحص المحادثة والصور</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════
              MODAL: REPORTED CHAT AUDIT & ACTION
              ═══════════════════════════════════════════════════════════════════ */}
          {activeReportDetails && (
            <div style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0, 0, 0, 0.85)',
              backdropFilter: 'blur(8px)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}>
              <div className="glass-panel gold-glow-border fade-in" style={{
                width: '100%',
                maxWidth: '740px',
                maxHeight: '90vh',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                borderRadius: '18px',
              }}>
                {/* Modal Header */}
                <div style={{
                  padding: '18px 24px',
                  background: 'rgba(239, 68, 68, 0.1)',
                  borderBottom: '1px solid rgba(239, 68, 68, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <ShieldAlert size={24} color="#ef4444" />
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '1.1rem', color: '#fff' }}>
                        تدقيق وفحص محادثة مبلّغ عنها (Chat Abuse Audit)
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#f87171' }}>
                        السبب: {activeReportDetails.report.reason} • مقدم البلاغ: {activeReportDetails.report.reporterType === 'OWNER' ? 'صاحب السيارة' : 'ماسح الملصق المجهول'}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => setActiveReportDetails(null)}
                    style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}
                  >
                    <X size={22} />
                  </button>
                </div>

                {/* Complaint Info & Car details */}
                <div style={{
                  padding: '14px 24px',
                  background: 'rgba(255,255,255,0.02)',
                  borderBottom: '1px solid var(--border-subtle)',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '12px',
                  fontSize: '0.82rem',
                }}>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>السيارة: </span>
                    <strong style={{ color: '#fff' }}>{activeReportDetails.car.brand} {activeReportDetails.car.model} ({activeReportDetails.car.plateNumber || 'بدون لوحة'})</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>مالك السيارة: </span>
                    <strong style={{ color: 'var(--gold-primary)' }}>{activeReportDetails.owner.name} ({activeReportDetails.owner.phone})</strong>
                  </div>
                  <div style={{ gridColumn: '1 / -1', color: 'var(--text-secondary)' }}>
                    <span style={{ color: 'var(--text-muted)' }}>نص الشكوى المقدمة: </span>
                    <em>"{activeReportDetails.report.details || 'لا توجد ملاحظات إضافية'}"</em>
                  </div>
                </div>

                {/* Chat Messages Scroll */}
                <div style={{
                  flex: 1,
                  padding: '20px 24px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  background: '#090d14',
                }}>
                  <div style={{ textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '8px' }}>
                    ── سجل المحادثة الكامل المتبادل بين الطرفين ──
                  </div>

                  {activeReportDetails.messages.map((msg) => {
                    const isReporter = msg.senderType === 'REPORTER';
                    return (
                      <div
                        key={msg.id}
                        style={{
                          alignSelf: isReporter ? 'flex-end' : 'flex-start',
                          maxWidth: '80%',
                          background: isReporter ? 'rgba(56, 189, 248, 0.12)' : 'rgba(245, 190, 24, 0.12)',
                          border: isReporter ? '1px solid rgba(56, 189, 248, 0.3)' : '1px solid rgba(245, 190, 24, 0.3)',
                          borderRadius: '12px',
                          padding: '10px 14px',
                          color: '#fff',
                        }}
                      >
                        <div style={{
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          color: isReporter ? '#38bdf8' : 'var(--gold-primary)',
                          marginBottom: '4px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}>
                          <span>{isReporter ? 'ماسح الـ Tag المجهول' : 'صاحب المركبة'}</span>
                          <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                            {new Date(msg.createdAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.88rem', lineHeight: 1.6 }}>{msg.content}</div>
                        {msg.imageUrl && (
                          <div style={{ marginTop: '10px' }}>
                            <a
                              href={resolveProductImageUrl(msg.imageUrl)}
                              target="_blank"
                              rel="noreferrer"
                              title="انقر لفتح الصورة بالحجم الكامل"
                              style={{ display: 'inline-block' }}
                            >
                              <img
                                src={resolveProductImageUrl(msg.imageUrl)}
                                alt="صورة مرفقة بالبلاغ"
                                style={{
                                  maxWidth: '100%',
                                  maxHeight: '260px',
                                  borderRadius: '10px',
                                  border: '1px solid rgba(255,255,255,0.2)',
                                  boxShadow: '0 4px 14px rgba(0,0,0,0.4)',
                                  display: 'block',
                                  objectFit: 'cover',
                                  cursor: 'pointer'
                                }}
                              />
                            </a>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                              🔍 انقر على الصورة لفتحها بالحجم الكامل
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Action Buttons Footer */}
                <div style={{
                  padding: '16px 24px',
                  background: 'rgba(20, 27, 39, 0.95)',
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      type="button"
                      disabled={isActingReport}
                      onClick={() => {
                        const isReporterAbuser = activeReportDetails.report.reporterType === 'OWNER';
                        const targetLabel = isReporterAbuser ? 'المُبلّغ المسيء (ماسح الـ Tag)' : 'صاحب السيارة';
                        if (window.confirm(`هل أنت متأكد من حظر ${targetLabel} نهائياً وعبر الـ IP وإنهاء المحادثة؟`)) {
                          handleTakeReportAction(activeReportDetails.report.id, 'BLOCK_USER');
                        }
                      }}
                      style={{
                        background: 'rgba(239, 68, 68, 0.2)',
                        color: '#f87171',
                        border: '1px solid #ef4444',
                        padding: '9px 16px',
                        borderRadius: '10px',
                        fontWeight: 800,
                        cursor: 'pointer',
                        fontSize: '0.82rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Ban size={16} />
                      <span>
                        {activeReportDetails.report.reporterType === 'OWNER'
                          ? 'حظر المُبلّغ (ماسح الـ Tag) وإنهاء المحادثة'
                          : 'حظر صاحب السيارة وإنهاء المحادثة'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isActingReport}
                      onClick={() => handleTakeReportAction(activeReportDetails.report.id, 'TERMINATE_CHAT')}
                      style={{
                        background: 'rgba(245, 158, 11, 0.15)',
                        color: '#fbbf24',
                        border: '1px solid rgba(245, 158, 11, 0.4)',
                        padding: '9px 16px',
                        borderRadius: '10px',
                        fontWeight: 800,
                        cursor: 'pointer',
                        fontSize: '0.82rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Lock size={16} />
                      <span>إغلاق المحادثة المسيئة</span>
                    </button>

                    <button
                      type="button"
                      disabled={isActingReport}
                      onClick={() => handleTakeReportAction(activeReportDetails.report.id, 'DISMISS')}
                      style={{
                        background: 'rgba(255, 255, 255, 0.05)',
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border-subtle)',
                        padding: '9px 16px',
                        borderRadius: '10px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontSize: '0.82rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Check size={16} />
                      <span>تجاهل البلاغ (سليم)</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveReportDetails(null)}
                    className="btn-ghost"
                    style={{ fontSize: '0.82rem' }}
                  >
                    إغلاق المعاينة
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ──────────────── QUICK CANNED MESSAGES MANAGEMENT TAB ──────────────── */}
          {currentTab === 'quick_messages' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Header Hero Card */}
              <div className="kpi-card gold-glow-border fade-in" style={{ padding: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <div style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '14px',
                      background: 'rgba(245, 190, 24, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '1px solid rgba(245, 190, 24, 0.3)',
                    }}>
                      <MessageCircle color="var(--gold-primary)" size={26} />
                    </div>
                    <div>
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                        إدارة أسباب التواصل والرسائل السريعة
                      </h3>
                      <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', margin: '4px 0 0 0' }}>
                        التحكم الكامل في شاشة أسباب التواصل والرسائل المعروضة للمُبلّغ عند مسح الـ Tag في التطبيق والويب (إضافة، تعديل، حذف، تغيير الترتيب، وتفعيل/تعطيل لحظي).
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={handleOpenAddQuickMsg}
                      className="btn-primary"
                      style={{
                        padding: '10px 18px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        boxShadow: '0 4px 14px rgba(245, 190, 24, 0.25)',
                      }}
                    >
                      <PlusCircle size={18} />
                      <span>إضافة سبب تواصل جديد</span>
                    </button>
                    <button
                      type="button"
                      onClick={loadQuickMessages}
                      disabled={isLoadingQuickMessages}
                      className="btn-ghost"
                      style={{ padding: '10px 14px' }}
                    >
                      <RefreshCw size={16} className={isLoadingQuickMessages ? 'spin-icon' : ''} />
                    </button>
                  </div>
                </div>

                {/* Quick Stats Strip */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '14px',
                  marginTop: '22px',
                  paddingTop: '18px',
                  borderTop: '1px solid var(--border-subtle)',
                }}>
                  <div style={{ background: 'rgba(255, 255, 255, 0.02)', padding: '12px 16px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>إجمالي الرسائل</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#fff', marginTop: '4px' }}>
                      {quickMessagesList.length}
                    </div>
                  </div>
                  <div style={{ background: 'rgba(16, 185, 129, 0.05)', padding: '12px 16px', borderRadius: '10px', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
                    <div style={{ fontSize: '0.78rem', color: '#10b981' }}>المفعلة للمستخدمين</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                      {quickMessagesList.filter(m => m.isActive !== false).length}
                    </div>
                  </div>
                  <div style={{ background: 'rgba(239, 68, 68, 0.05)', padding: '12px 16px', borderRadius: '10px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                    <div style={{ fontSize: '0.78rem', color: '#ef4444' }}>المعطلة مؤقتاً</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#ef4444', marginTop: '4px' }}>
                      {quickMessagesList.filter(m => m.isActive === false).length}
                    </div>
                  </div>
                </div>
              </div>

              {/* Cards Grid */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
                gap: '18px',
              }}>
                {quickMessagesList.map((msg, index) => {
                  const getCategoryLabel = (cat) => {
                    switch (cat) {
                      case 'BLOCKING': return { label: '🚗 سيارة قافلة', bg: 'rgba(239, 68, 68, 0.15)', text: '#f87171', border: 'rgba(239, 68, 68, 0.3)' };
                      case 'LIGHTS': return { label: '💡 إضاءة / أنوار', bg: 'rgba(245, 190, 24, 0.15)', text: 'var(--gold-primary)', border: 'rgba(245, 190, 24, 0.3)' };
                      case 'ALARM': return { label: '🔊 إنذار مستمر', bg: 'rgba(249, 115, 22, 0.15)', text: '#fb923c', border: 'rgba(249, 115, 22, 0.3)' };
                      case 'EMERGENCY': return { label: '🚨 طوارئ قصوى', bg: 'rgba(220, 38, 38, 0.2)', text: '#ef4444', border: 'rgba(220, 38, 38, 0.4)' };
                      default: return { label: '💬 تنبيه عام', bg: 'rgba(56, 189, 248, 0.15)', text: '#38bdf8', border: 'rgba(56, 189, 248, 0.3)' };
                    }
                  };
                  const catInfo = getCategoryLabel(msg.category);

                  return (
                    <div
                      key={msg.id}
                      className="kpi-card fade-in"
                      style={{
                        padding: '20px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        border: msg.isActive !== false ? '1px solid var(--border-subtle)' : '1px dashed rgba(255, 255, 255, 0.1)',
                        opacity: msg.isActive !== false ? 1 : 0.65,
                        transition: 'all 0.2s ease',
                      }}
                    >
                      <div>
                        {/* Card Header */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{
                              background: 'rgba(255, 255, 255, 0.06)',
                              color: 'var(--text-secondary)',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '6px',
                            }}>
                              #{msg.displayOrder !== undefined ? msg.displayOrder + 1 : index + 1}
                            </span>
                            <span style={{
                              background: catInfo.bg,
                              color: catInfo.text,
                              border: `1px solid ${catInfo.border}`,
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              padding: '2px 10px',
                              borderRadius: '20px',
                            }}>
                              {catInfo.label}
                            </span>
                          </div>

                          {/* Active / Inactive badge button */}
                          <button
                            type="button"
                            onClick={() => handleToggleQuickMsg(msg.id, msg.isActive !== false)}
                            style={{
                              background: msg.isActive !== false ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.12)',
                              color: msg.isActive !== false ? '#10b981' : '#f87171',
                              border: `1px solid ${msg.isActive !== false ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                              borderRadius: '20px',
                              padding: '3px 10px',
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <span style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              background: msg.isActive !== false ? '#10b981' : '#f87171',
                            }}></span>
                            <span>{msg.isActive !== false ? 'مفعلة' : 'معطلة'}</span>
                          </button>
                        </div>

                        {/* Title (Arabic & English) */}
                        <h4 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--gold-primary)', margin: '0 0 4px 0' }}>
                          {msg.title}
                        </h4>
                        <div dir="ltr" style={{ fontSize: '0.82rem', fontWeight: 700, color: msg.titleEn ? '#38bdf8' : 'var(--text-muted)', marginBottom: '10px', textAlign: 'left' }}>
                          {msg.titleEn || 'No English title set yet'}
                        </div>

                        {/* Text Content (Arabic & English) */}
                        <div style={{
                          background: 'rgba(0, 0, 0, 0.25)',
                          padding: '12px 14px',
                          borderRadius: '10px',
                          border: '1px solid rgba(255, 255, 255, 0.05)',
                          fontSize: '0.88rem',
                          color: '#e2e8f0',
                          lineHeight: '1.6',
                          minHeight: '64px',
                        }}>
                          <div>"{msg.text}"</div>
                          {msg.textEn && (
                            <div dir="ltr" style={{
                              marginTop: '8px',
                              paddingTop: '8px',
                              borderTop: '1px dashed rgba(255, 255, 255, 0.08)',
                              color: '#94a3b8',
                              fontSize: '0.82rem',
                              textAlign: 'left',
                            }}>
                              "{msg.textEn}"
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Card Actions Footer */}
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginTop: '16px',
                        paddingTop: '14px',
                        borderTop: '1px solid var(--border-subtle)',
                      }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          الأيقونة: {msg.icon || 'message'}
                        </span>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenEditQuickMsg(msg)}
                            style={{
                              background: 'rgba(245, 190, 24, 0.1)',
                              color: 'var(--gold-primary)',
                              border: '1px solid rgba(245, 190, 24, 0.25)',
                              padding: '6px 12px',
                              borderRadius: '8px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            <Edit3 size={14} />
                            <span>تعديل</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteQuickMsg(msg.id, msg.title)}
                            style={{
                              background: 'rgba(239, 68, 68, 0.1)',
                              color: '#f87171',
                              border: '1px solid rgba(239, 68, 68, 0.25)',
                              padding: '6px 10px',
                              borderRadius: '8px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <Trash2 size={14} />
                            <span>حذف</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Empty state */}
              {quickMessagesList.length === 0 && !isLoadingQuickMessages && (
                <div style={{
                  padding: '60px 20px',
                  textAlign: 'center',
                  background: 'var(--bg-card)',
                  borderRadius: '16px',
                  border: '1px dashed var(--border-subtle)',
                }}>
                  <MessageCircle size={48} color="var(--text-muted)" style={{ margin: '0 auto 12px auto' }} />
                  <h4 style={{ color: '#fff', fontSize: '1.1rem', margin: '0 0 8px 0' }}>لا توجد رسائل سريعة حالياً</h4>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: '0 0 18px 0' }}>
                    أضف رسائل سريعة ليتمكن المُبلّغون من إرسالها لأصحاب السيارات.
                  </p>
                  <button type="button" onClick={handleOpenAddQuickMsg} className="btn-primary" style={{ padding: '9px 18px' }}>
                    + إضافة أول رسالة سريعة
                  </button>
                </div>
              )}

              {/* Add / Edit Modal */}
              {quickModalOpen && createPortal(
                <div style={{
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: 'rgba(5, 7, 10, 0.85)',
                  backdropFilter: 'blur(8px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 99999,
                  padding: '16px',
                }}>
                  <div className="kpi-card gold-glow-border fade-in" style={{
                    width: '100%',
                    maxWidth: '680px',
                    maxHeight: '90vh',
                    overflowY: 'auto',
                    padding: '28px',
                    background: '#0d131f',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '10px',
                          background: 'rgba(245, 190, 24, 0.15)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                          <MessageCircle color="var(--gold-primary)" size={20} />
                        </div>
                        <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                          {editingQuickMsg ? 'تعديل سبب التواصل / الرسالة السريعة' : 'إضافة سبب تواصل ورسالة جديدة'}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setQuickModalOpen(false)}
                        className="btn-ghost"
                        style={{ padding: '6px' }}
                      >
                        <X size={20} />
                      </button>
                    </div>

                    <form onSubmit={handleSaveQuickMsg} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            عنوان سبب التواصل (بالعربي):
                          </label>
                          <input
                            type="text"
                            className="input-field"
                            placeholder="مثال: السيارة تعيقني، الأنوار تعمل..."
                            value={quickForm.title}
                            onChange={(e) => setQuickForm({ ...quickForm, title: e.target.value })}
                            required
                            style={{ width: '100%' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: '#38bdf8', marginBottom: '6px' }}>
                            عنوان سبب التواصل (English):
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            className="input-field"
                            placeholder="e.g. Lights Left On, Car Blocking..."
                            value={quickForm.titleEn}
                            onChange={(e) => setQuickForm({ ...quickForm, titleEn: e.target.value })}
                            style={{ width: '100%', textAlign: 'left' }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            النص الافتراضي للرسالة (بالعربي):
                          </label>
                          <textarea
                            className="input-field"
                            rows={4}
                            placeholder="مثال: مرحباً! سيارتك تعيق حركتي في الوقت الحالي، أرجو تحريكها لطفاً."
                            value={quickForm.text}
                            onChange={(e) => setQuickForm({ ...quickForm, text: e.target.value })}
                            required
                            style={{ width: '100%', resize: 'vertical' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: '#38bdf8', marginBottom: '6px' }}>
                            النص الافتراضي للرسالة (English):
                          </label>
                          <textarea
                            dir="ltr"
                            className="input-field"
                            rows={4}
                            placeholder="e.g. Hello! Your car headlights are still on..."
                            value={quickForm.textEn}
                            onChange={(e) => setQuickForm({ ...quickForm, textEn: e.target.value })}
                            style={{ width: '100%', resize: 'vertical', textAlign: 'left' }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            الأيقونة والرمز:
                          </label>
                          <select
                            className="input-field"
                            value={quickForm.icon || 'car'}
                            onChange={(e) => setQuickForm({ ...quickForm, icon: e.target.value })}
                            style={{ width: '100%' }}
                          >
                            <option value="car">🚗 سيارة (Car)</option>
                            <option value="light">💡 إضاءة / فوانيس (Light)</option>
                            <option value="warning">⚠️ تحذير / طارئ (Warning)</option>
                            <option value="construction">🚧 أعمال وإنشاءات (Roadwork)</option>
                            <option value="parking">🅿️ موقف وركنة (Parking)</option>
                            <option value="shield">🛡️ أمان وحماية (Security)</option>
                            <option value="wrench">🔧 صيانة وعطل (Repair)</option>
                            <option value="more">⋯ سبب آخر (More / Other)</option>
                          </select>
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            التصنيف:
                          </label>
                          <select
                            className="input-field"
                            value={quickForm.category}
                            onChange={(e) => setQuickForm({ ...quickForm, category: e.target.value })}
                            style={{ width: '100%' }}
                          >
                            <option value="BLOCKING">🚗 سيارة قافلة (Blocking)</option>
                            <option value="LIGHTS">💡 إضاءة / فوانيس (Lights)</option>
                            <option value="ALARM">🔊 إنذار صوتي (Alarm)</option>
                            <option value="EMERGENCY">🚨 طوارئ (Emergency)</option>
                            <option value="GENERAL">💬 عام (General)</option>
                          </select>
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            ترتيب الظهور:
                          </label>
                          <input
                            type="number"
                            min="0"
                            className="input-field"
                            value={quickForm.displayOrder}
                            onChange={(e) => setQuickForm({ ...quickForm, displayOrder: parseInt(e.target.value) || 0 })}
                            style={{ width: '100%' }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '4px' }}>
                        <input
                          type="checkbox"
                          id="quickActiveCheck"
                          checked={quickForm.isActive}
                          onChange={(e) => setQuickForm({ ...quickForm, isActive: e.target.checked })}
                          style={{ width: '18px', height: '18px', accentColor: 'var(--gold-primary)', cursor: 'pointer' }}
                        />
                        <label htmlFor="quickActiveCheck" style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff', cursor: 'pointer' }}>
                          تفعيل الرسالة وجعلها متاحة للمُبلّغين فوراً
                        </label>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
                        <button
                          type="button"
                          onClick={() => setQuickModalOpen(false)}
                          className="btn-ghost"
                          style={{ padding: '10px 18px' }}
                        >
                          إلغاء
                        </button>
                        <button
                          type="submit"
                          disabled={isSavingQuickMsg}
                          className="btn-primary"
                          style={{ padding: '10px 22px', fontWeight: 700 }}
                        >
                          {isSavingQuickMsg ? 'جاري الحفظ...' : (editingQuickMsg ? 'حفظ التعديلات' : 'إضافة الرسالة')}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>,
                document.body
              )}
            </div>
          )}

          {/* ──────────────── TAB: STORE PRODUCTS MANAGEMENT ──────────────── */}
          {currentTab === 'store' && (
            <div className="fade-in">
              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '10px',
                      background: 'rgba(245, 190, 24, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '1px solid rgba(245, 190, 24, 0.3)',
                    }}>
                      <ShoppingBag size={22} color="var(--gold-primary)" />
                    </div>
                    <div>
                      <h2 style={{ fontSize: '1.45rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                        إدارة متجر ركنة والمنتجات والعروض
                      </h2>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', margin: '3px 0 0 0' }}>
                        التحكم الكامل في أسعار الملصقات، الخصومات، الصور، وإضافة أو إزالة المنتجات وتحديد توفرها لحظياً في التطبيق.
                      </p>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    onClick={storeSubTab === 'products' ? loadProducts : loadBanners}
                    className="btn-ghost"
                    style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px' }}
                    title="تحديث البيانات"
                  >
                    <RefreshCw size={16} className={(isLoadingProducts || isLoadingBanners) ? 'spin' : ''} />
                    <span>تحديث</span>
                  </button>

                  {storeSubTab === 'products' ? (
                    <button
                      type="button"
                      onClick={handleOpenAddProduct}
                      className="btn-primary"
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', fontWeight: 800 }}
                    >
                      <PlusCircle size={18} />
                      <span>إضافة منتج جديد</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleOpenAddBanner}
                      className="btn-primary"
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', fontWeight: 800 }}
                    >
                      <PlusCircle size={18} />
                      <span>إضافة شريحة سلايدر جديدة</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Sub-Tabs Switcher */}
              <div style={{
                display: 'flex',
                gap: '12px',
                marginBottom: '22px',
                borderBottom: '1px solid var(--border-subtle)',
                paddingBottom: '14px',
              }}>
                <button
                  type="button"
                  onClick={() => setStoreSubTab('products')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '8px 18px',
                    borderRadius: '10px',
                    fontSize: '0.88rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    background: storeSubTab === 'products' ? 'var(--gold-primary)' : 'rgba(255, 255, 255, 0.05)',
                    color: storeSubTab === 'products' ? '#000' : 'var(--text-secondary)',
                    border: `1px solid ${storeSubTab === 'products' ? 'var(--gold-primary)' : 'rgba(255, 255, 255, 0.1)'}`,
                    transition: 'all 0.2s ease',
                  }}
                >
                  <ShoppingBag size={17} />
                  <span>معرض المنتجات والعروض ({productsList.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStoreSubTab('slider');
                    if (bannersList.length === 0) loadBanners();
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '8px 18px',
                    borderRadius: '10px',
                    fontSize: '0.88rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    background: storeSubTab === 'slider' ? 'var(--gold-primary)' : 'rgba(255, 255, 255, 0.05)',
                    color: storeSubTab === 'slider' ? '#000' : 'var(--text-secondary)',
                    border: `1px solid ${storeSubTab === 'slider' ? 'var(--gold-primary)' : 'rgba(255, 255, 255, 0.1)'}`,
                    transition: 'all 0.2s ease',
                  }}
                >
                  <ImageIcon size={17} />
                  <span>سلايدر وبانرات المتجر ({bannersList.length})</span>
                </button>
              </div>

              {/* Products SubTab View */}
              {storeSubTab === 'products' && (
                <>
                  {/* KPI Summary Cards */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: '16px',
                    marginBottom: '26px',
                  }}>
                    <div className="kpi-card">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>إجمالي المنتجات</span>
                        <ShoppingBag size={18} color="var(--gold-primary)" />
                      </div>
                      <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fff', marginTop: '8px' }}>
                        {productsList.length}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        معروضة في شاشة المتجر
                      </div>
                    </div>

                    <div className="kpi-card">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>متوفرة للطلب الآن</span>
                        <CheckCircle2 size={18} color="#10b981" />
                      </div>
                      <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#10b981', marginTop: '8px' }}>
                        {productsList.filter((p) => p.inStock !== false).length}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        يمكن للمستخدمين شراؤها فوراً
                      </div>
                    </div>

                    <div className="kpi-card">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>غير متوفرة حالياً</span>
                        <AlertCircle size={18} color="#ef4444" />
                      </div>
                      <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#ef4444', marginTop: '8px' }}>
                        {productsList.filter((p) => p.inStock === false).length}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        تظهر كـ نفد من المخزون
                      </div>
                    </div>

                    <div className="kpi-card">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>عروض وخصومات نشطة</span>
                        <Flame size={18} color="#f97316" />
                      </div>
                      <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#f97316', marginTop: '8px' }}>
                        {productsList.filter((p) => p.originalPrice && p.originalPrice > p.price).length}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        منتجات بأسعار مخفضة
                      </div>
                    </div>
                  </div>

                  {/* Products Cards Grid */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
                    gap: '20px',
                  }}>
                    {productsList.length === 0 ? (
                      <div style={{
                        gridColumn: '1 / -1',
                        textAlign: 'center',
                        padding: '60px 20px',
                        background: 'rgba(255, 255, 255, 0.02)',
                        borderRadius: '16px',
                        border: '1px dashed var(--border-subtle)',
                      }}>
                        <ShoppingBag size={48} color="var(--gold-primary)" style={{ margin: '0 auto 16px', opacity: 0.7 }} />
                        <h3 style={{ color: '#fff', fontSize: '1.15rem', marginBottom: '8px', fontWeight: 800 }}>لا توجد أي منتجات معروضة في المتجر حالياً</h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginBottom: '20px', maxWidth: '420px', margin: '0 auto 20px' }}>
                          ابدأ بإضافة أول منتج لمتجر ركنة (مثل ملصق الشنطة الذكي أو ملصق الزجاج) وحدد سعره والعروض ليظهر فوراً في التطبيق.
                        </p>
                        <button
                          type="button"
                          onClick={handleOpenAddProduct}
                          className="btn-primary"
                          style={{ padding: '10px 24px', fontSize: '0.92rem', fontWeight: 800, margin: '0 auto', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                        >
                          <PlusCircle size={18} />
                          <span>إضافة أول منتج للمتجر الآن</span>
                        </button>
                      </div>
                    ) : (
                      productsList.map((prod, index) => {
                        let featList = [];
                        try {
                          if (typeof prod.features === 'string') {
                            const parsed = JSON.parse(prod.features);
                            if (Array.isArray(parsed)) featList = parsed;
                            else featList = [prod.features];
                          } else if (Array.isArray(prod.features)) {
                            featList = prod.features;
                          }
                        } catch (_) {
                          featList = prod.features ? [prod.features] : [];
                        }

                        const hasDiscount = prod.originalPrice && prod.originalPrice > prod.price;
                        const discountVal = prod.discountPercent || (hasDiscount ? Math.round((1 - prod.price / prod.originalPrice) * 100) : null);

                        return (
                          <div
                            key={prod.id}
                            className="kpi-card fade-in"
                            style={{
                              padding: '0',
                              overflow: 'hidden',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              border: prod.inStock !== false ? '1px solid var(--border-subtle)' : '1px dashed rgba(239, 68, 68, 0.4)',
                              opacity: prod.inStock !== false ? 1 : 0.72,
                              transition: 'all 0.22s ease',
                            }}
                          >
                            {/* Product Visual Header / Image Preview */}
                            <div style={{
                              position: 'relative',
                              height: '175px',
                              background: 'linear-gradient(180deg, rgba(20, 24, 33, 0.8) 0%, rgba(13, 16, 23, 0.98) 100%)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                            }}>
                              {/* Status Badge (Top Right in RTL) */}
                              <div style={{ position: 'absolute', top: '12px', right: '12px', zIndex: 2 }}>
                                {prod.badgeText && (
                                  <span style={{
                                    background: 'rgba(0, 0, 0, 0.85)',
                                    color: 'var(--gold-primary)',
                                    border: '1px solid rgba(245, 190, 24, 0.35)',
                                    padding: '4px 10px',
                                    borderRadius: '8px',
                                    fontSize: '0.74rem',
                                    fontWeight: 800,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                  }}>
                                    <Sparkles size={12} />
                                    {prod.badgeText}
                                  </span>
                                )}
                              </div>

                              {/* Stock Availability Pill (Top Left in RTL) */}
                              <div style={{ position: 'absolute', top: '12px', left: '12px', zIndex: 2 }}>
                                <button
                                  type="button"
                                  onClick={() => handleToggleProductStock(prod.id)}
                                  title="اضغط للتبديل السريع"
                                  style={{
                                    background: prod.inStock !== false ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                                    color: prod.inStock !== false ? '#10b981' : '#f87171',
                                    border: `1px solid ${prod.inStock !== false ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                                    borderRadius: '20px',
                                    padding: '4px 12px',
                                    fontSize: '0.74rem',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                  }}
                                >
                                  <span style={{
                                    width: '7px',
                                    height: '7px',
                                    borderRadius: '50%',
                                    background: prod.inStock !== false ? '#10b981' : '#f87171',
                                  }}></span>
                                  <span>{prod.inStock !== false ? 'متوفر للطلب' : 'غير متوفر حالياً'}</span>
                                </button>
                              </div>

                              {/* Real Image Rendering */}
                              {resolveProductImageUrl(prod.imageAsset) ? (
                                <img
                                  src={resolveProductImageUrl(prod.imageAsset)}
                                  alt={prod.name}
                                  style={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    width: '100%',
                                    height: '100%',
                                    objectFit: 'cover',
                                    zIndex: 1,
                                  }}
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                              ) : null}

                              {/* Fallback if image fails or is empty */}
                              <div style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '8px',
                                color: 'var(--text-secondary)',
                                zIndex: 0,
                              }}>
                                <div style={{
                                  width: '84px',
                                  height: '56px',
                                  borderRadius: '12px',
                                  background: 'rgba(245, 190, 24, 0.1)',
                                  border: '1px solid rgba(245, 190, 24, 0.25)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  boxShadow: '0 4px 14px rgba(0,0,0,0.4)',
                                }}>
                                  <ImageIcon size={30} color="var(--gold-primary)" />
                                </div>
                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                  بدون صورة
                                </span>
                              </div>

                              {/* Aesthetic Gradient Overlay for badges and texts readability */}
                              <div style={{
                                position: 'absolute',
                                inset: 0,
                                background: 'linear-gradient(180deg, rgba(0, 0, 0, 0.55) 0%, rgba(0, 0, 0, 0.05) 50%, rgba(0, 0, 0, 0.65) 100%)',
                                zIndex: 1,
                                pointerEvents: 'none',
                              }} />

                              {/* Discount Ribbon (Bottom Right) */}
                              {hasDiscount && (
                                <div style={{
                                  position: 'absolute',
                                  bottom: '10px',
                                  right: '12px',
                                  background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                                  color: '#fff',
                                  padding: '3px 10px',
                                  borderRadius: '8px',
                                  fontSize: '0.74rem',
                                  fontWeight: 800,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  boxShadow: '0 2px 8px rgba(239, 68, 68, 0.35)',
                                }}>
                                  <Flame size={12} />
                                  <span>خصم {discountVal}% </span>
                                </div>
                              )}
                            </div>

                            {/* Card Content */}
                            <div style={{ padding: '20px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                              <div>
                                {/* Title & Price Header */}
                                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', marginBottom: '8px' }}>
                                  <div style={{ flex: 1 }}>
                                    <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', margin: '0 0 4px 0' }}>
                                      {prod.name}
                                    </h3>
                                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                                      {prod.subtitle}
                                    </p>
                                  </div>

                                  <div style={{ textAlign: 'left', minWidth: '85px' }}>
                                    <div style={{ fontSize: '1.45rem', fontWeight: 900, color: 'var(--gold-primary)', lineHeight: 1 }}>
                                      {prod.price} <span style={{ fontSize: '0.82rem' }}>ج.م</span>
                                    </div>
                                    {hasDiscount && (
                                      <div style={{ fontSize: '0.78rem', color: '#888', textDecoration: 'line-through', marginTop: '3px' }}>
                                        {prod.originalPrice} ج.م
                                      </div>
                                    )}
                                    <div style={{ fontSize: '0.68rem', color: '#10b981', fontWeight: 700, marginTop: '2px' }}>

                                    </div>
                                  </div>
                                </div>

                                <div style={{ height: '1px', background: 'rgba(255, 255, 255, 0.08)', margin: '14px 0' }} />

                                {/* Features List */}
                                <div style={{ marginBottom: '16px' }}>
                                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '8px' }}>
                                    المواصفات الفنية والمميزات:
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    {featList.map((feat, fIdx) => (
                                      <div key={fIdx} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                                        <CheckCircle2 size={14} color="var(--gold-primary)" style={{ flexShrink: 0, marginTop: '2px' }} />
                                        <span style={{ lineHeight: 1.35 }}>{feat}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>

                              {/* Actions Row */}
                              <div style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                paddingTop: '14px',
                                borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                                marginTop: 'auto',
                              }}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditProduct(prod)}
                                  className="btn-primary"
                                  style={{
                                    flex: 1,
                                    padding: '9px 12px',
                                    fontSize: '0.82rem',
                                    fontWeight: 700,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '6px',
                                  }}
                                >
                                  <Edit3 size={15} />
                                  <span>تعديل السعر والعروض</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleProductStock(prod.id)}
                                  style={{
                                    padding: '9px 12px',
                                    borderRadius: '8px',
                                    background: prod.inStock !== false ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.15)',
                                    color: prod.inStock !== false ? '#f87171' : '#10b981',
                                    border: `1px solid ${prod.inStock !== false ? 'rgba(239, 68, 68, 0.25)' : 'rgba(16, 185, 129, 0.3)'}`,
                                    fontSize: '0.82rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                  }}
                                  title={prod.inStock !== false ? 'جعله غير متوفر' : 'جعله متوفر'}
                                >
                                  <span>{prod.inStock !== false ? 'تعيين غير متوفر' : 'تعيين متوفر'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteProduct(prod)}
                                  style={{
                                    padding: '9px',
                                    borderRadius: '8px',
                                    background: 'rgba(239, 68, 68, 0.1)',
                                    color: '#f87171',
                                    border: '1px solid rgba(239, 68, 68, 0.25)',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                  title="حذف المنتج نهائياً من المتجر"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}

              {/* Slider & Banners Management Section */}
              {storeSubTab === 'slider' && (
                <div>
                  {/* Slider KPIs */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: '16px',
                    marginBottom: '26px',
                  }}>
                    <div className="kpi-card">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>إجمالي شرائح السلايدر</span>
                        <ImageIcon size={18} color="var(--gold-primary)" />
                      </div>
                      <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fff', marginTop: '8px' }}>
                        {bannersList.length}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        بانرات مسجلة في شريط العرض
                      </div>
                    </div>

                    <div className="kpi-card">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>معروضة ونشطة بالسلايدر</span>
                        <CheckCircle2 size={18} color="#10b981" />
                      </div>
                      <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#10b981', marginTop: '8px' }}>
                        {bannersList.filter((b) => b.isActive !== false).length}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        تظهر وتنزلق للمستخدمين في التطبيق
                      </div>
                    </div>

                    <div className="kpi-card">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>شرائح مخفية مؤقتاً</span>
                        <EyeOff size={18} color="#f59e0b" />
                      </div>
                      <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#f59e0b', marginTop: '8px' }}>
                        {bannersList.filter((b) => b.isActive === false).length}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        معطلة ومستثناة من العرض التلقائي
                      </div>
                    </div>
                  </div>

                  {/* Banners Grid */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
                    gap: '20px',
                  }}>
                    {bannersList.length === 0 ? (
                      <div style={{
                        gridColumn: '1 / -1',
                        textAlign: 'center',
                        padding: '60px 20px',
                        background: 'rgba(255, 255, 255, 0.02)',
                        borderRadius: '16px',
                        border: '1px dashed var(--border-subtle)',
                      }}>
                        <ImageIcon size={48} color="var(--text-muted)" style={{ margin: '0 auto 16px', opacity: 0.6 }} />
                        <h3 style={{ color: '#fff', fontSize: '1.1rem', marginBottom: '8px' }}>لا توجد أي شرائح في السلايدر حالياً</h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '18px' }}>
                          أضف صور وبانرات توضيحية لتعريف المستخدمين بأماكن التثبيت وخصائص ملصق ركنة
                        </p>
                        <button
                          type="button"
                          onClick={handleOpenAddBanner}
                          className="btn-primary"
                          style={{ padding: '8px 20px', fontSize: '0.88rem' }}
                        >
                          <PlusCircle size={16} />
                          <span>إضافة أول شريحة الآن</span>
                        </button>
                      </div>
                    ) : (
                      bannersList.map((banner, index) => {
                        const resolvedImg = resolveProductImageUrl(banner.image);
                        return (
                          <div
                            key={banner.id || index}
                            style={{
                              background: 'var(--bg-card)',
                              border: `1px solid ${banner.isActive !== false ? 'rgba(245, 190, 24, 0.25)' : 'rgba(255, 255, 255, 0.08)'}`,
                              borderRadius: '16px',
                              overflow: 'hidden',
                              display: 'flex',
                              flexDirection: 'column',
                              transition: 'all 0.25s ease',
                              boxShadow: '0 8px 20px rgba(0,0,0,0.25)',
                              opacity: banner.isActive !== false ? 1 : 0.72,
                            }}
                          >
                            {/* Card Image Banner with Overlay */}
                            <div style={{ position: 'relative', height: '170px', width: '100%', background: '#0a0a0c' }}>
                              {resolvedImg ? (
                                <img
                                  src={resolvedImg}
                                  alt={banner.title || 'شريحة سلايدر'}
                                  style={{
                                    width: '100%',
                                    height: '100%',
                                    objectFit: 'cover',
                                    filter: banner.isActive === false ? 'grayscale(80%)' : 'none',
                                  }}
                                  onError={(e) => {
                                    e.target.style.display = 'none';
                                  }}
                                />
                              ) : (
                                <div style={{
                                  width: '100%',
                                  height: '100%',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  background: 'linear-gradient(135deg, #1c1c24, #0f0f14)',
                                  color: 'var(--text-muted)',
                                }}>
                                  <ImageIcon size={36} />
                                </div>
                              )}

                              {/* Gradient overlay */}
                              <div style={{
                                position: 'absolute',
                                inset: 0,
                                background: 'linear-gradient(to top, rgba(15,15,20,0.92) 0%, rgba(15,15,20,0.2) 60%, transparent 100%)',
                              }} />

                              {/* Top Bar Badges */}
                              <div style={{
                                position: 'absolute',
                                top: '10px',
                                left: '12px',
                                right: '12px',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                              }}>
                                <span style={{
                                  background: banner.isActive !== false ? 'rgba(16, 185, 129, 0.9)' : 'rgba(239, 68, 68, 0.9)',
                                  color: '#fff',
                                  fontSize: '0.7rem',
                                  fontWeight: 800,
                                  padding: '3px 9px',
                                  borderRadius: '20px',
                                  backdropFilter: 'blur(4px)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}>
                                  {banner.isActive !== false ? '● نشطة في السلايدر' : '○ مخفية مؤقتاً'}
                                </span>

                                <span style={{
                                  background: 'rgba(0, 0, 0, 0.65)',
                                  color: 'var(--gold-primary)',
                                  fontSize: '0.72rem',
                                  fontWeight: 800,
                                  padding: '3px 8px',
                                  borderRadius: '8px',
                                  border: '1px solid rgba(245, 190, 24, 0.3)',
                                }}>
                                  الترتيب: #{banner.sortOrder || (index + 1)}
                                </span>
                              </div>

                              {/* Bottom of Image overlay: Badge and Location */}
                              <div style={{
                                position: 'absolute',
                                bottom: '8px',
                                right: '12px',
                                left: '12px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                              }}>
                                {banner.badge && (
                                  <span style={{
                                    background: 'rgba(245, 190, 24, 0.95)',
                                    color: '#000',
                                    fontSize: '0.68rem',
                                    fontWeight: 900,
                                    padding: '2px 8px',
                                    borderRadius: '6px',
                                  }}>
                                    {banner.badge}
                                  </span>
                                )}
                                {banner.location && (
                                  <span style={{
                                    color: '#e2e8f0',
                                    fontSize: '0.74rem',
                                    fontWeight: 700,
                                    textShadow: '0 1px 3px rgba(0,0,0,0.8)',
                                  }}>
                                    📍 {banner.location}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Card Body */}
                            <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', flex: 1 }}>
                              <h4 style={{
                                color: '#fff',
                                fontSize: '0.98rem',
                                fontWeight: 800,
                                margin: '0 0 6px',
                                lineHeight: 1.3,
                              }}>
                                {banner.title || 'بدون عنوان رئيسي'}
                              </h4>

                              <p style={{
                                color: 'var(--text-secondary)',
                                fontSize: '0.8rem',
                                margin: '0 0 14px',
                                lineHeight: 1.45,
                                flex: 1,
                              }}>
                                {banner.subtitle || 'لا يوجد وصف فرعي للشريحة'}
                              </p>

                              {/* Image path info */}
                              <div style={{
                                background: 'rgba(255, 255, 255, 0.03)',
                                border: '1px solid rgba(255, 255, 255, 0.06)',
                                borderRadius: '8px',
                                padding: '6px 10px',
                                marginBottom: '14px',
                                fontSize: '0.72rem',
                                color: 'var(--text-muted)',
                                direction: 'ltr',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}>
                                🖼️ {banner.image}
                              </div>

                              {/* Card Actions */}
                              <div style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                borderTop: '1px solid var(--border-subtle)',
                                paddingTop: '12px',
                              }}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditBanner(banner)}
                                  className="btn-ghost"
                                  style={{
                                    flex: 1,
                                    padding: '7px 12px',
                                    fontSize: '0.8rem',
                                    fontWeight: 700,
                                    justifyContent: 'center',
                                    gap: '6px',
                                    border: '1px solid var(--border-subtle)',
                                  }}
                                >
                                  <Edit3 size={14} />
                                  <span>تعديل الشريحة</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleBanner(banner)}
                                  style={{
                                    padding: '7px 11px',
                                    borderRadius: '8px',
                                    background: banner.isActive !== false ? 'rgba(245, 190, 24, 0.12)' : 'rgba(16, 185, 129, 0.15)',
                                    color: banner.isActive !== false ? 'var(--gold-primary)' : '#34d399',
                                    border: `1px solid ${banner.isActive !== false ? 'rgba(245, 190, 24, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                  title={banner.isActive !== false ? 'إخفاء الشريحة مؤقتاً من السلايدر' : 'تفعيل ظهور الشريحة في السلايدر'}
                                >
                                  {banner.isActive !== false ? <EyeOff size={15} /> : <Eye size={15} />}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteBanner(banner)}
                                  style={{
                                    padding: '7px 11px',
                                    borderRadius: '8px',
                                    background: 'rgba(239, 68, 68, 0.1)',
                                    color: '#f87171',
                                    border: '1px solid rgba(239, 68, 68, 0.25)',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                  title="حذف الشريحة نهائياً من السلايدر"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Add / Edit Product Modal */}
              {productModalOpen && createPortal(
                <div style={{
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: 'rgba(0, 0, 0, 0.78)',
                  backdropFilter: 'blur(6px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 99999,
                  padding: '20px',
                }}>
                  <div style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '18px',
                    width: '100%',
                    maxWidth: '560px',
                    maxHeight: '90vh',
                    overflowY: 'auto',
                    padding: '26px',
                    boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
                  }} className="fade-in">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                          width: '34px',
                          height: '34px',
                          borderRadius: '8px',
                          background: 'rgba(245, 190, 24, 0.15)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--gold-primary)',
                        }}>
                          <ShoppingBag size={18} />
                        </div>
                        <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                          {editingProduct ? 'تعديل بيانات المنتج والعروض' : 'إضافة منتج جديد لمتجر ركنة'}
                        </h3>
                      </div>
                      <button
                        onClick={() => setProductModalOpen(false)}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}
                      >
                        <X size={20} />
                      </button>
                    </div>

                    <form onSubmit={handleSaveProduct} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      {/* Name */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          اسم المنتج (Title):
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          placeholder="مثال: ملصق شنطة السيارة الذكي (Trunk Badge)"
                          value={productForm.name}
                          onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                          required
                          style={{ width: '100%' }}
                        />
                      </div>

                      {/* Subtitle */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          الوصف المختصر (Subtitle):
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          placeholder="مثال: مخصص للتثبيت الخارجي المتين على شنطة أو خلفية السيارة"
                          value={productForm.subtitle}
                          onChange={(e) => setProductForm({ ...productForm, subtitle: e.target.value })}
                          style={{ width: '100%' }}
                        />
                      </div>

                      {/* Pricing & Discounts Grid */}
                      <div style={{
                        background: 'rgba(245, 190, 24, 0.04)',
                        border: '1px solid rgba(245, 190, 24, 0.15)',
                        borderRadius: '12px',
                        padding: '14px',
                      }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--gold-primary)', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Percent size={14} />
                          <span>التحكم في الأسعار والعروض والخصومات:</span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                              سعر البيع (ج.م) *:
                            </label>
                            <input
                              type="number"
                              step="1"
                              min="1"
                              className="input-field"
                              placeholder="149"
                              value={productForm.price}
                              onChange={(e) => {
                                const newPrice = e.target.value;
                                let disc = productForm.discountPercent;
                                if (productForm.originalPrice && Number(productForm.originalPrice) > Number(newPrice)) {
                                  disc = Math.round((1 - Number(newPrice) / Number(productForm.originalPrice)) * 100);
                                }
                                setProductForm({ ...productForm, price: newPrice, discountPercent: disc });
                              }}
                              required
                              style={{ width: '100%', fontWeight: 700, color: 'var(--gold-primary)' }}
                            />
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                              السعر قبل الخصم:
                            </label>
                            <input
                              type="number"
                              step="1"
                              min="0"
                              className="input-field"
                              placeholder="189"
                              value={productForm.originalPrice}
                              onChange={(e) => {
                                const orig = e.target.value;
                                let disc = '';
                                if (orig && Number(orig) > Number(productForm.price)) {
                                  disc = Math.round((1 - Number(productForm.price) / Number(orig)) * 100);
                                }
                                setProductForm({ ...productForm, originalPrice: orig, discountPercent: disc });
                              }}
                              style={{ width: '100%' }}
                            />
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                              نسبة الخصم %:
                            </label>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              className="input-field"
                              placeholder="20"
                              value={productForm.discountPercent}
                              onChange={(e) => setProductForm({ ...productForm, discountPercent: e.target.value })}
                              style={{ width: '100%' }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Badge Text */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          شارة التمييز / بادج العرض (Badge Text):
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          placeholder="مثال: هيكل مدرع مقاوم للعوامل الجوية / أو: عرض محدود"
                          value={productForm.badgeText}
                          onChange={(e) => setProductForm({ ...productForm, badgeText: e.target.value })}
                          style={{ width: '100%' }}
                        />
                      </div>

                      {/* Image Selector, Upload & Presets */}
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                          <label style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                            الصورة المعروضة للمنتج:
                          </label>
                          {productForm.imageAsset && (
                            <button
                              type="button"
                              onClick={() => setProductForm({ ...productForm, imageAsset: '' })}
                              style={{
                                background: 'rgba(239, 68, 68, 0.15)',
                                color: '#f87171',
                                border: '1px solid rgba(239, 68, 68, 0.3)',
                                borderRadius: '6px',
                                padding: '3px 10px',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              <Trash2 size={12} />
                              إزالة الصورة
                            </button>
                          )}
                        </div>

                        {/* Image Preview & Upload Button Row */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '14px',
                          padding: '12px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px dashed rgba(255, 255, 255, 0.15)',
                          borderRadius: '12px',
                          marginBottom: '10px',
                        }}>
                          {/* Live Image Box */}
                          <div style={{
                            width: '100px',
                            height: '66px',
                            borderRadius: '8px',
                            background: '#0d1017',
                            border: '1px solid rgba(255, 255, 255, 0.1)',
                            overflow: 'hidden',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            position: 'relative',
                          }}>
                            {resolveProductImageUrl(productForm.imageAsset) ? (
                              <img
                                src={resolveProductImageUrl(productForm.imageAsset)}
                                alt="معاينة"
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                              />
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', color: 'var(--text-muted)' }}>
                                <ImageIcon size={22} />
                                <span style={{ fontSize: '0.66rem' }}>لا توجد صورة</span>
                              </div>
                            )}
                          </div>

                          {/* Upload controls */}
                          <div style={{ flex: 1 }}>
                            <input
                              type="file"
                              ref={imageFileInputRef}
                              accept="image/*"
                              onChange={handleImageFileChange}
                              style={{ display: 'none' }}
                            />
                            <button
                              type="button"
                              onClick={() => imageFileInputRef.current?.click()}
                              disabled={isUploadingImage}
                              style={{
                                background: 'linear-gradient(135deg, rgba(245, 190, 24, 0.2) 0%, rgba(245, 190, 24, 0.08) 100%)',
                                color: 'var(--gold-primary)',
                                border: '1px solid rgba(245, 190, 24, 0.4)',
                                borderRadius: '8px',
                                padding: '7px 14px',
                                fontSize: '0.8rem',
                                fontWeight: 800,
                                cursor: isUploadingImage ? 'wait' : 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                marginBottom: '6px',
                              }}
                            >
                              <Upload size={14} />
                              <span>{isUploadingImage ? 'جاري رفع الصورة...' : 'رفع صورة جديدة من جهازك'}</span>
                            </button>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              يدعم ملفات JPG, PNG, WebP حتى 10MB ويتم رفعها وتخزينها فوراً.
                            </div>
                          </div>
                        </div>

                        {/* Presets and URL Input */}
                        <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => setProductForm({ ...productForm, imageAsset: 'assets/images/store/tag_trunk.jpg' })}
                            style={{
                              background: productForm.imageAsset === 'assets/images/store/tag_trunk.jpg' ? 'rgba(245, 190, 24, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                              color: productForm.imageAsset === 'assets/images/store/tag_trunk.jpg' ? 'var(--gold-primary)' : 'var(--text-secondary)',
                              border: `1px solid ${productForm.imageAsset === 'assets/images/store/tag_trunk.jpg' ? 'var(--gold-primary)' : 'rgba(255, 255, 255, 0.1)'}`,
                              borderRadius: '8px',
                              padding: '5px 12px',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            🚗 ملصق الشنطة الخارجي
                          </button>

                          <button
                            type="button"
                            onClick={() => setProductForm({ ...productForm, imageAsset: 'assets/images/store/tag_glass.jpg' })}
                            style={{
                              background: productForm.imageAsset === 'assets/images/store/tag_glass.jpg' ? 'rgba(245, 190, 24, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                              color: productForm.imageAsset === 'assets/images/store/tag_glass.jpg' ? 'var(--gold-primary)' : 'var(--text-secondary)',
                              border: `1px solid ${productForm.imageAsset === 'assets/images/store/tag_glass.jpg' ? 'var(--gold-primary)' : 'rgba(255, 255, 255, 0.1)'}`,
                              borderRadius: '8px',
                              padding: '5px 12px',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            🪟 ملصق الزجاج الشفاف
                          </button>

                          <button
                            type="button"
                            onClick={() => setProductForm({ ...productForm, imageAsset: 'assets/images/store/tag_scan.jpg' })}
                            style={{
                              background: productForm.imageAsset === 'assets/images/store/tag_scan.jpg' ? 'rgba(245, 190, 24, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                              color: productForm.imageAsset === 'assets/images/store/tag_scan.jpg' ? 'var(--gold-primary)' : 'var(--text-secondary)',
                              border: `1px solid ${productForm.imageAsset === 'assets/images/store/tag_scan.jpg' ? 'var(--gold-primary)' : 'rgba(255, 255, 255, 0.1)'}`,
                              borderRadius: '8px',
                              padding: '5px 12px',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            📱 مسح الهاتف الذكي
                          </button>
                        </div>

                        <input
                          type="text"
                          className="input-field"
                          placeholder="أو اكتب مسار الصورة / الرابط المباشر https://..."
                          value={productForm.imageAsset}
                          onChange={(e) => setProductForm({ ...productForm, imageAsset: e.target.value })}
                          style={{ width: '100%', direction: 'ltr', fontSize: '0.82rem' }}
                        />
                      </div>

                      {/* Features Bullets */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          المواصفات والمميزات (اكتب كل ميزة في سطر منفصل):
                        </label>
                        <textarea
                          className="input-field"
                          rows={4}
                          placeholder="شريحة NFC مدمجة معززة لسرعة القراءة في ثانية واحدة&#10;رمز QR محمي بطبقة كربونية مضادة للخدش والأتربة&#10;مقاوم للماء وغسيل السيارات وموجات الحرارة العالية&#10;لاصق 3M قوي جداً لا يترك أي أثر عند الإزالة"
                          value={productForm.featuresText}
                          onChange={(e) => setProductForm({ ...productForm, featuresText: e.target.value })}
                          style={{ width: '100%', resize: 'vertical', lineHeight: 1.5 }}
                        />
                      </div>

                      {/* Order and InStock Checkbox */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', alignItems: 'center' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            ترتيب الظهور بالمتجر:
                          </label>
                          <input
                            type="number"
                            min="1"
                            className="input-field"
                            value={productForm.sortOrder}
                            onChange={(e) => setProductForm({ ...productForm, sortOrder: parseInt(e.target.value) || 1 })}
                            style={{ width: '100%' }}
                          />
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '22px' }}>
                          <input
                            type="checkbox"
                            id="prodInStockCheck"
                            checked={productForm.inStock}
                            onChange={(e) => setProductForm({ ...productForm, inStock: e.target.checked })}
                            style={{ width: '18px', height: '18px', accentColor: 'var(--gold-primary)', cursor: 'pointer' }}
                          />
                          <label htmlFor="prodInStockCheck" style={{ fontSize: '0.86rem', fontWeight: 700, color: '#fff', cursor: 'pointer' }}>
                            متوفر للطلب في المتجر الآن
                          </label>
                        </div>
                      </div>

                      {/* Modal Actions */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', marginTop: '14px' }}>
                        <button
                          type="button"
                          onClick={() => setProductModalOpen(false)}
                          className="btn-ghost"
                          style={{ padding: '10px 18px' }}
                        >
                          إلغاء
                        </button>
                        <button
                          type="submit"
                          disabled={isSavingProduct}
                          className="btn-primary"
                          style={{ padding: '10px 24px', fontWeight: 800 }}
                        >
                          {isSavingProduct ? 'جاري الحفظ...' : (editingProduct ? 'حفظ تعديلات المنتج' : 'إضافة المنتج للمتجر')}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>,
                document.body
              )}

              {/* Add / Edit Banner Modal */}
              {bannerModalOpen && createPortal(
                <div style={{
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: 'rgba(0, 0, 0, 0.78)',
                  backdropFilter: 'blur(6px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 99999,
                  padding: '20px',
                }}>
                  <div style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '18px',
                    width: '100%',
                    maxWidth: '560px',
                    maxHeight: '90vh',
                    overflowY: 'auto',
                    padding: '26px',
                    boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
                  }} className="fade-in">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                          width: '34px',
                          height: '34px',
                          borderRadius: '8px',
                          background: 'rgba(245, 190, 24, 0.15)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                          <ImageIcon size={18} color="var(--gold-primary)" />
                        </div>
                        <div>
                          <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#fff' }}>
                            {editingBanner ? 'تعديل شريحة السلايدر' : 'إضافة شريحة جديدة للسلايدر'}
                          </h3>
                          <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            تحكم بالصورة المعروضة والنصوص التوضيحية في شريط العرض العلوي
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBannerModalOpen(false)}
                        style={{
                          background: 'rgba(255, 255, 255, 0.05)',
                          border: 'none',
                          color: 'var(--text-muted)',
                          borderRadius: '8px',
                          padding: '6px',
                          cursor: 'pointer',
                        }}
                      >
                        <X size={18} />
                      </button>
                    </div>

                    <form onSubmit={handleSaveBanner} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      {/* Banner Image Preview & Upload */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                          صورة الشريحة / البانر: *
                        </label>

                        {/* Hidden File Input */}
                        <input
                          type="file"
                          ref={bannerFileInputRef}
                          style={{ display: 'none' }}
                          accept="image/*"
                          onChange={handleBannerImageFileChange}
                        />

                        {/* Live Image Preview */}
                        <div style={{
                          height: '180px',
                          borderRadius: '12px',
                          border: '1px solid var(--border-subtle)',
                          overflow: 'hidden',
                          background: '#09090c',
                          position: 'relative',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginBottom: '10px',
                        }}>
                          {resolveProductImageUrl(bannerForm.image) ? (
                            <img
                              src={resolveProductImageUrl(bannerForm.image)}
                              alt="معاينة الشريحة"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            <div style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                              <ImageIcon size={40} style={{ opacity: 0.4, margin: '0 auto 8px' }} />
                              <div style={{ fontSize: '0.8rem' }}>لم يتم تحديد أو رفع صورة بعد</div>
                            </div>
                          )}

                          {isUploadingBannerImage && (
                            <div style={{
                              position: 'absolute',
                              inset: 0,
                              background: 'rgba(0,0,0,0.7)',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '8px',
                              color: 'var(--gold-primary)',
                              fontSize: '0.85rem',
                              fontWeight: 700,
                            }}>
                              <RefreshCw size={24} className="spin" />
                              <span>جاري رفع الصورة إلى الخادم...</span>
                            </div>
                          )}
                        </div>

                        {/* Upload & Clear Buttons */}
                        <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                          <button
                            type="button"
                            onClick={() => bannerFileInputRef.current && bannerFileInputRef.current.click()}
                            disabled={isUploadingBannerImage}
                            className="btn-primary"
                            style={{
                              flex: 1,
                              padding: '8px 12px',
                              fontSize: '0.82rem',
                              fontWeight: 800,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                            }}
                          >
                            <UploadCloud size={16} />
                            <span>رفع صورة جديدة من جهازك</span>
                          </button>

                          {bannerForm.image && (
                            <button
                              type="button"
                              onClick={() => setBannerForm({ ...bannerForm, image: '' })}
                              style={{
                                padding: '8px 14px',
                                borderRadius: '10px',
                                background: 'rgba(239, 68, 68, 0.1)',
                                color: '#f87171',
                                border: '1px solid rgba(239, 68, 68, 0.25)',
                                cursor: 'pointer',
                                fontSize: '0.82rem',
                                fontWeight: 700,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                              }}
                            >
                              <Trash2 size={15} />
                              <span>إزالة الصورة</span>
                            </button>
                          )}
                        </div>

                        {/* Preset Fast Selection */}
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', alignSelf: 'center', marginLeft: '4px' }}>
                            أو اختر صورة جاهزة:
                          </span>
                          <button
                            type="button"
                            onClick={() => setBannerForm({ ...bannerForm, image: 'assets/images/store/tag_trunk.jpg' })}
                            style={{
                              background: bannerForm.image === 'assets/images/store/tag_trunk.jpg' ? 'rgba(245, 190, 24, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                              color: bannerForm.image === 'assets/images/store/tag_trunk.jpg' ? 'var(--gold-primary)' : 'var(--text-secondary)',
                              border: `1px solid ${bannerForm.image === 'assets/images/store/tag_trunk.jpg' ? 'var(--gold-primary)' : 'rgba(255, 255, 255, 0.1)'}`,
                              borderRadius: '8px',
                              padding: '4px 10px',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            🚗 ملصق الشنطة
                          </button>

                          <button
                            type="button"
                            onClick={() => setBannerForm({ ...bannerForm, image: 'assets/images/store/tag_glass.jpg' })}
                            style={{
                              background: bannerForm.image === 'assets/images/store/tag_glass.jpg' ? 'rgba(245, 190, 24, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                              color: bannerForm.image === 'assets/images/store/tag_glass.jpg' ? 'var(--gold-primary)' : 'var(--text-secondary)',
                              border: `1px solid ${bannerForm.image === 'assets/images/store/tag_glass.jpg' ? 'var(--gold-primary)' : 'rgba(255, 255, 255, 0.1)'}`,
                              borderRadius: '8px',
                              padding: '4px 10px',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            🪟 ملصق الزجاج
                          </button>

                          <button
                            type="button"
                            onClick={() => setBannerForm({ ...bannerForm, image: 'assets/images/store/tag_scan.jpg' })}
                            style={{
                              background: bannerForm.image === 'assets/images/store/tag_scan.jpg' ? 'rgba(245, 190, 24, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                              color: bannerForm.image === 'assets/images/store/tag_scan.jpg' ? 'var(--gold-primary)' : 'var(--text-secondary)',
                              border: `1px solid ${bannerForm.image === 'assets/images/store/tag_scan.jpg' ? 'var(--gold-primary)' : 'rgba(255, 255, 255, 0.1)'}`,
                              borderRadius: '8px',
                              padding: '4px 10px',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            📱 مسح الهاتف
                          </button>
                        </div>

                        {/* Direct input */}
                        <input
                          type="text"
                          className="input-field"
                          placeholder="أو اكتب رابط مباشر للصورة https://..."
                          value={bannerForm.image}
                          onChange={(e) => setBannerForm({ ...bannerForm, image: e.target.value })}
                          style={{ width: '100%', direction: 'ltr', fontSize: '0.82rem' }}
                        />
                      </div>

                      {/* Title & Badge */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '14px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            العنوان الرئيسي:
                          </label>
                          <input
                            type="text"
                            className="input-field"
                            placeholder="مثال: تثبيت ملصق الزجاج الخلفي"
                            value={bannerForm.title}
                            onChange={(e) => setBannerForm({ ...bannerForm, title: e.target.value })}
                            style={{ width: '100%' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            شارة مميزة (Badge):
                          </label>
                          <input
                            type="text"
                            className="input-field"
                            placeholder="مثال: الأكثر طلباً"
                            value={bannerForm.badge}
                            onChange={(e) => setBannerForm({ ...bannerForm, badge: e.target.value })}
                            style={{ width: '100%' }}
                          />
                        </div>
                      </div>

                      {/* Location Note */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          مكان التثبيت / الملاحظة المكانية:
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          placeholder="مثال: يوضع على زجاج السيارة الخلفي بشكل مخفي وأنيق"
                          value={bannerForm.location}
                          onChange={(e) => setBannerForm({ ...bannerForm, location: e.target.value })}
                          style={{ width: '100%' }}
                        />
                      </div>

                      {/* Subtitle / Description */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          الوصف الفرعي للشريحة:
                        </label>
                        <textarea
                          className="input-field"
                          rows={2}
                          placeholder="مثال: قراءة فورية بدون تلامس عبر الهاتف الذكي أو مسح الرمز المباشر"
                          value={bannerForm.subtitle}
                          onChange={(e) => setBannerForm({ ...bannerForm, subtitle: e.target.value })}
                          style={{ width: '100%', resize: 'vertical', lineHeight: 1.4 }}
                        />
                      </div>

                      {/* Sort Order and Active Checkbox */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', alignItems: 'center' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            ترتيب الشريحة في السلايدر:
                          </label>
                          <input
                            type="number"
                            min="1"
                            className="input-field"
                            value={bannerForm.sortOrder}
                            onChange={(e) => setBannerForm({ ...bannerForm, sortOrder: parseInt(e.target.value) || 1 })}
                            style={{ width: '100%' }}
                          />
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '22px' }}>
                          <input
                            type="checkbox"
                            id="bannerIsActiveCheck"
                            checked={bannerForm.isActive}
                            onChange={(e) => setBannerForm({ ...bannerForm, isActive: e.target.checked })}
                            style={{ width: '18px', height: '18px', accentColor: 'var(--gold-primary)', cursor: 'pointer' }}
                          />
                          <label htmlFor="bannerIsActiveCheck" style={{ fontSize: '0.86rem', fontWeight: 700, color: '#fff', cursor: 'pointer' }}>
                            نشطة وتظهر في السلايدر الآن
                          </label>
                        </div>
                      </div>

                      {/* Modal Actions */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', marginTop: '14px' }}>
                        <button
                          type="button"
                          onClick={() => setBannerModalOpen(false)}
                          className="btn-ghost"
                          style={{ padding: '10px 18px' }}
                        >
                          إلغاء
                        </button>
                        <button
                          type="submit"
                          disabled={isUploadingBannerImage}
                          className="btn-primary"
                          style={{ padding: '10px 24px', fontWeight: 800 }}
                        >
                          {editingBanner ? 'حفظ تعديلات الشريحة' : 'إضافة الشريحة للسلايدر'}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>,
                document.body
              )}
            </div>
          )}

          {/* ════════════════ TAB: SHIPPING & GOVERNORATES ════════════════ */}
          {currentTab === 'shipping_govs' && (
            <div className="fade-in">
              {/* Header Banner */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '10px',
                      background: 'rgba(245, 190, 24, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '1px solid rgba(245, 190, 24, 0.3)',
                    }}>
                      <MapPin size={22} color="var(--gold-primary)" />
                    </div>
                    <div>
                      <h2 style={{ fontSize: '1.45rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                        إدارة محافظات الشحن والتوصيل (27 محافظة مصرية)
                      </h2>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', margin: '3px 0 0 0' }}>
                        التحكم الكامل في أسعار الشحن، مدة التوصيل، وتفعيل أو إيقاف استلام الطلبات لكل محافظة لحظياً في التطبيق.
                      </p>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    onClick={loadGovernorates}
                    disabled={loadingGovs}
                    className="btn-ghost"
                    style={{ fontSize: '0.85rem' }}
                  >
                    <RefreshCw size={16} className={loadingGovs ? 'spin' : ''} />
                    <span>تحديث البيانات</span>
                  </button>

                  <button
                    onClick={handleOpenAddGov}
                    className="btn-primary"
                    style={{ fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '8px' }}
                  >
                    <PlusCircle size={18} />
                    <span>إضافة محافظة جديدة</span>
                  </button>
                </div>
              </div>

              {/* KPI Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
                <div className="kpi-card">
                  <div className="kpi-title">إجمالي المحافظات المسجلة</div>
                  <div className="kpi-val" style={{ color: '#fff' }}>{governorates.length}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    تغطي جمهورية مصر العربية
                  </div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-title">محافظات التوصيل النشطة</div>
                  <div className="kpi-val" style={{ color: '#10b981' }}>
                    {governorates.filter((g) => g.isActive).length}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    جاهزة لاستقبال الطلبات في التطبيق
                  </div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-title">محافظات الشحن المجاني</div>
                  <div className="kpi-val" style={{ color: 'var(--gold-primary)' }}>
                    {governorates.filter((g) => g.shippingFee === 0).length}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    مصاريف الشحن 0 ج.م
                  </div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-title">إجمالي طلبات الشحن المسجلة</div>
                  <div className="kpi-val" style={{ color: '#60a5fa' }}>
                    {governorates.reduce((acc, g) => acc + (g.ordersCount || 0), 0)}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    طلبات عبر كافة المحافظات
                  </div>
                </div>
              </div>

              {/* Filters Bar */}
              <div className="glass-panel" style={{ padding: '16px 20px', marginBottom: '20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: '280px' }}>
                  <div style={{ position: 'relative', width: '100%', maxWidth: '360px' }}>
                    <Search size={18} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      placeholder="ابحث باسم المحافظة (بالعربية أو الإنجليزية)..."
                      value={govSearch}
                      onChange={(e) => setGovSearch(e.target.value)}
                      className="admin-input"
                      style={{ paddingRight: '38px', width: '100%' }}
                    />
                  </div>

                  {govSearch && (
                    <button
                      onClick={() => setGovSearch('')}
                      className="btn-ghost"
                      style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                    >
                      إلغاء البحث
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  {/* Status filter */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>حالة التوصيل:</span>
                    <select
                      value={govStatusFilter}
                      onChange={(e) => setGovStatusFilter(e.target.value)}
                      className="admin-input"
                      style={{ padding: '6px 12px', fontSize: '0.84rem', minWidth: '130px' }}
                    >
                      <option value="ALL">جميع الحالات</option>
                      <option value="ACTIVE">النشطة فقط ✅</option>
                      <option value="INACTIVE">المعطلة مؤقتاً ⏸️</option>
                    </select>
                  </div>

                  {/* Fee filter */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>تكلفة الشحن:</span>
                    <select
                      value={govFeeFilter}
                      onChange={(e) => setGovFeeFilter(e.target.value)}
                      className="admin-input"
                      style={{ padding: '6px 12px', fontSize: '0.84rem', minWidth: '130px' }}
                    >
                      <option value="ALL">جميع الرسوم</option>
                      <option value="FREE">شحن مجاني (0 ج.م)</option>
                      <option value="PAID">شحن مدفوع</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Governorates Table */}
              <div className="glass-panel" style={{ overflow: 'hidden' }}>
                {loadingGovs && governorates.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                    <RefreshCw size={36} className="spin" style={{ margin: '0 auto 16px', display: 'block', color: 'var(--gold-primary)' }} />
                    <p style={{ margin: 0, fontSize: '0.95rem' }}>جارٍ تحميل بيانات المحافظات وأسعار الشحن...</p>
                  </div>
                ) : (
                  (() => {
                    const filteredGovs = governorates.filter((g) => {
                      const matchesSearch =
                        !govSearch.trim() ||
                        g.nameAr?.toLowerCase().includes(govSearch.trim().toLowerCase()) ||
                        g.nameEn?.toLowerCase().includes(govSearch.trim().toLowerCase());

                      const matchesStatus =
                        govStatusFilter === 'ALL' ||
                        (govStatusFilter === 'ACTIVE' && g.isActive) ||
                        (govStatusFilter === 'INACTIVE' && !g.isActive);

                      const matchesFee =
                        govFeeFilter === 'ALL' ||
                        (govFeeFilter === 'FREE' && g.shippingFee === 0) ||
                        (govFeeFilter === 'PAID' && g.shippingFee > 0);

                      return matchesSearch && matchesStatus && matchesFee;
                    });

                    if (filteredGovs.length === 0) {
                      return (
                        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                          <MapPin size={42} style={{ margin: '0 auto 14px', display: 'block', color: 'var(--text-muted)', opacity: 0.5 }} />
                          <p style={{ margin: 0, fontSize: '1rem', color: '#fff', fontWeight: 600 }}>لم يتم العثور على أي محافظة مطابقة</p>
                          <p style={{ margin: '6px 0 0 0', fontSize: '0.82rem' }}>جرب تعديل كلمات البحث أو الفلاتر المعروضة أعلاه.</p>
                        </div>
                      );
                    }

                    return (
                      <div style={{ overflowX: 'auto' }}>
                        <table className="admin-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                          <thead>
                            <tr style={{ background: 'rgba(255, 255, 255, 0.03)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
                              <th style={{ padding: '14px 16px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>ترتيب</th>
                              <th style={{ padding: '14px 16px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>اسم المحافظة</th>
                              <th style={{ padding: '14px 16px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>مصاريف الشحن</th>
                              <th style={{ padding: '14px 16px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>مدة التوصيل المتوقعة</th>
                              <th style={{ padding: '14px 16px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>طلبات الشحن</th>
                              <th style={{ padding: '14px 16px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>حالة التوصيل</th>
                              <th style={{ padding: '14px 16px', fontSize: '0.82rem', color: 'var(--text-secondary)', textAlign: 'center' }}>الإجراءات</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredGovs.map((gov) => (
                              <tr key={gov.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.04)', transition: 'background 0.15s ease' }}>
                                <td style={{ padding: '14px 16px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                  #{gov.sortOrder ?? 0}
                                </td>
                                <td style={{ padding: '14px 16px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <div style={{
                                      width: '28px',
                                      height: '28px',
                                      borderRadius: '8px',
                                      background: gov.isActive ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      color: gov.isActive ? '#10b981' : '#f87171',
                                      flexShrink: 0,
                                    }}>
                                      <MapPin size={15} />
                                    </div>
                                    <div>
                                      <div style={{ fontWeight: 700, color: '#fff', fontSize: '0.94rem' }}>
                                        {gov.nameAr}
                                      </div>
                                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', direction: 'ltr', textAlign: 'right' }}>
                                        {gov.nameEn}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td style={{ padding: '14px 16px' }}>
                                  {gov.shippingFee === 0 ? (
                                    <span style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      padding: '3px 10px',
                                      borderRadius: '12px',
                                      fontSize: '0.78rem',
                                      fontWeight: 800,
                                      background: 'rgba(16, 185, 129, 0.15)',
                                      color: '#10b981',
                                      border: '1px solid rgba(16, 185, 129, 0.3)',
                                    }}>
                                      <span>شحن مجاني (0 ج.م)</span>
                                    </span>
                                  ) : (
                                    <span style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      padding: '3px 10px',
                                      borderRadius: '12px',
                                      fontSize: '0.78rem',
                                      fontWeight: 800,
                                      background: 'rgba(245, 190, 24, 0.15)',
                                      color: 'var(--gold-primary)',
                                      border: '1px solid rgba(245, 190, 24, 0.3)',
                                    }}>
                                      <span>{gov.shippingFee} ج.م</span>
                                    </span>
                                  )}
                                </td>
                                <td style={{ padding: '14px 16px', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <Clock size={14} color="var(--text-muted)" />
                                    <span>{gov.deliveryTime || 'خلال 24-48 ساعة'}</span>
                                  </div>
                                </td>
                                <td style={{ padding: '14px 16px', fontSize: '0.86rem' }}>
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    padding: '2px 8px',
                                    borderRadius: '8px',
                                    fontSize: '0.78rem',
                                    fontWeight: 700,
                                    background: 'rgba(255, 255, 255, 0.05)',
                                    color: '#fff',
                                  }}>
                                    <span>{gov.ordersCount || 0} طلب</span>
                                  </span>
                                </td>
                                <td style={{ padding: '14px 16px' }}>
                                  <button
                                    onClick={() => handleToggleGovStatus(gov)}
                                    style={{
                                      border: 'none',
                                      background: 'transparent',
                                      cursor: 'pointer',
                                      padding: 0,
                                    }}
                                    title="انقر لتبديل حالة التوصيل"
                                  >
                                    {gov.isActive ? (
                                      <span className="badge badge-active" style={{ cursor: 'pointer' }}>
                                        <span className="pulse-dot" style={{ background: '#10b981' }}></span>
                                        نشطة للتوصيل ✅
                                      </span>
                                    ) : (
                                      <span className="badge badge-paused" style={{ cursor: 'pointer', background: 'rgba(239, 68, 68, 0.15)', color: '#f87171' }}>
                                        معطلة مؤقتاً ⏸️
                                      </span>
                                    )}
                                  </button>
                                </td>
                                <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                                    <button
                                      onClick={() => handleOpenEditGov(gov)}
                                      className="btn-ghost"
                                      style={{ padding: '6px 10px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                                      title="تعديل بيانات المحافظة ورسوم الشحن"
                                    >
                                      <Edit3 size={15} color="var(--gold-primary)" />
                                      <span>تعديل</span>
                                    </button>

                                    <button
                                      onClick={() => handleDeleteGov(gov)}
                                      className="btn-ghost"
                                      style={{ padding: '6px 8px', color: '#f87171' }}
                                      title="حذف المحافظة نهائياً"
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()
                )}
              </div>

              {/* Add / Edit Governorate Modal */}
              {govModalOpen && createPortal(
                <div style={{
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: 'rgba(0, 0, 0, 0.75)',
                  backdropFilter: 'blur(6px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 99999,
                  padding: '20px',
                }}>
                  <div className="glass-panel" style={{ width: '100%', maxWidth: '520px', padding: '28px', border: '1px solid rgba(245, 190, 24, 0.3)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <MapPin size={22} color="var(--gold-primary)" />
                        <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                          {editingGov ? 'تعديل بيانات محافظة الشحن' : 'إضافة محافظة توصيل جديدة'}
                        </h3>
                      </div>
                      <button
                        onClick={() => setGovModalOpen(false)}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}
                      >
                        <X size={20} />
                      </button>
                    </div>

                    <form onSubmit={handleSaveGov} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '6px' }}>
                            اسم المحافظة (بالعربية) *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="مثال: القاهرة"
                            value={govForm.nameAr}
                            onChange={(e) => setGovForm({ ...govForm, nameAr: e.target.value })}
                            className="admin-input"
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '6px' }}>
                            اسم المحافظة (بالإنجليزية)
                          </label>
                          <input
                            type="text"
                            placeholder="مثال: Cairo"
                            value={govForm.nameEn}
                            onChange={(e) => setGovForm({ ...govForm, nameEn: e.target.value })}
                            className="admin-input"
                            style={{ direction: 'ltr', textAlign: 'right' }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '6px' }}>
                            رسوم الشحن (ج.م) *
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            required
                            placeholder="0 = شحن مجاني"
                            value={govForm.shippingFee}
                            onChange={(e) => setGovForm({ ...govForm, shippingFee: parseFloat(e.target.value) || 0 })}
                            className="admin-input"
                          />
                          <span style={{ fontSize: '0.72rem', color: govForm.shippingFee === 0 ? '#10b981' : 'var(--text-muted)', marginTop: '3px', display: 'block' }}>
                            {govForm.shippingFee === 0 ? '✨ سيتم احتساب الشحن مجاني للمستخدم' : `${govForm.shippingFee} ج.م تُضاف على الفاتورة`}
                          </span>
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '6px' }}>
                            مدة التوصيل التقديرية
                          </label>
                          <input
                            type="text"
                            placeholder="خلال 24-48 ساعة"
                            value={govForm.deliveryTime}
                            onChange={(e) => setGovForm({ ...govForm, deliveryTime: e.target.value })}
                            className="admin-input"
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', alignItems: 'center' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '6px' }}>
                            ترتيب العرض في التطبيق
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={govForm.sortOrder}
                            onChange={(e) => setGovForm({ ...govForm, sortOrder: parseInt(e.target.value) || 0 })}
                            className="admin-input"
                          />
                        </div>

                        <div style={{ paddingTop: '18px' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={govForm.isActive}
                              onChange={(e) => setGovForm({ ...govForm, isActive: e.target.checked })}
                              style={{ width: '18px', height: '18px', accentColor: 'var(--gold-primary)', cursor: 'pointer' }}
                            />
                            <span style={{ fontSize: '0.88rem', color: '#fff', fontWeight: 600 }}>
                              تفعيل التوصيل للمحافظة فوراً
                            </span>
                          </label>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '12px', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '16px' }}>
                        <button
                          type="button"
                          onClick={() => setGovModalOpen(false)}
                          className="btn-ghost"
                          style={{ fontSize: '0.88rem' }}
                        >
                          إلغاء
                        </button>

                        <button
                          type="submit"
                          disabled={isSavingGov}
                          className="btn-primary"
                          style={{ fontSize: '0.88rem', minWidth: '120px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                        >
                          {isSavingGov ? (
                            <>
                              <RefreshCw size={15} className="spin" />
                              <span>جارٍ الحفظ...</span>
                            </>
                          ) : (
                            <span>{editingGov ? 'حفظ التعديلات' : 'إضافة المحافظة'}</span>
                          )}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>,
                document.body
              )}
            </div>
          )}

          {/* ════════════════ TAB 11: ERROR TRACKING ════════════════ */}
          {currentTab === 'error_logs' && (
            <div className="fade-in">
              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '10px',
                      background: 'rgba(239, 68, 68, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <AlertTriangle size={22} color="#f87171" />
                    </div>
                    <div>
                      <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                        سجل مراقبة الأخطاء والاستثناءات (Error Tracking)
                      </h2>
                      <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        متابعة لحظية للأخطاء البرمجية (Exceptions) ومشاكل الاتصال بالسيرفر مع التفاصيل الفنية
                      </p>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <button
                    onClick={loadErrorLogs}
                    disabled={isLoadingErrorLogs}
                    className="btn-ghost"
                    style={{ fontSize: '0.85rem' }}
                  >
                    <RefreshCw size={15} className={isLoadingErrorLogs ? 'spin-icon' : ''} />
                    <span>تحديث السجل</span>
                  </button>

                  {errorLogsList.length > 0 && (
                    <button
                      onClick={handleClearAllErrors}
                      className="btn-ghost"
                      style={{
                        fontSize: '0.85rem',
                        color: '#f87171',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                      }}
                    >
                      <Trash2 size={15} />
                      <span>مسح كافة السجلات</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Stat Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '24px' }}>
                <div className="card" style={{ padding: '18px' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px' }}>إجمالي الأخطاء المسجلة</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 900, color: 'var(--text-primary)' }}>{errorLogsList.length}</div>
                </div>
                <div className="card" style={{ padding: '18px', borderLeft: '4px solid #ef4444' }}>
                  <div style={{ fontSize: '0.8rem', color: '#f87171', marginBottom: '6px' }}>أخطاء غير محلولة</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#ef4444' }}>{unresolvedErrorCount}</div>
                </div>
                <div className="card" style={{ padding: '18px', borderLeft: '4px solid #10b981' }}>
                  <div style={{ fontSize: '0.8rem', color: '#34d399', marginBottom: '6px' }}>أخطاء تمت معالجتها</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#10b981' }}>
                    {errorLogsList.filter(l => l.isResolved).length}
                  </div>
                </div>
              </div>

              {/* Filters */}
              <div style={{ display: 'flex', gap: '10px', marginBottom: '16px' }}>
                <button
                  onClick={() => setErrorLevelFilter('ALL')}
                  className={errorLevelFilter === 'ALL' ? 'btn-primary' : 'btn-ghost'}
                  style={{ fontSize: '0.82rem', padding: '6px 14px' }}
                >
                  الكل ({errorLogsList.length})
                </button>
                <button
                  onClick={() => setErrorLevelFilter('UNRESOLVED')}
                  className={errorLevelFilter === 'UNRESOLVED' ? 'btn-primary' : 'btn-ghost'}
                  style={{ fontSize: '0.82rem', padding: '6px 14px' }}
                >
                  غير المحلولة ({unresolvedErrorCount})
                </button>
                <button
                  onClick={() => setErrorLevelFilter('RESOLVED')}
                  className={errorLevelFilter === 'RESOLVED' ? 'btn-primary' : 'btn-ghost'}
                  style={{ fontSize: '0.82rem', padding: '6px 14px' }}
                >
                  المحلولة ({errorLogsList.filter(l => l.isResolved).length})
                </button>
              </div>

              {/* Logs List Table */}
              <div className="card" style={{ padding: '0', overflow: 'hidden' }}>
                {isLoadingErrorLogs ? (
                  <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <RefreshCw size={24} className="spin-icon" style={{ margin: '0 auto 12px' }} />
                    <div>جاري تحميل سجل الأخطاء...</div>
                  </div>
                ) : errorLogsList.length === 0 ? (
                  <div style={{ padding: '48px', textAlign: 'center' }}>
                    <CheckCircle2 size={42} color="#10b981" style={{ margin: '0 auto 12px' }} />
                    <h3 style={{ margin: '0 0 6px', color: 'var(--text-primary)' }}>النظام يعمل بكفاءة 100%</h3>
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                      لا توجد أي أخطاء أو استثناءات مسجلة في السيرفر حالياً
                    </p>
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                      <thead>
                        <tr style={{ background: 'var(--bg-main)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                          <th style={{ padding: '14px 16px' }}>الحالة والنوع</th>
                          <th style={{ padding: '14px 16px' }}>المسار والطلب (Route)</th>
                          <th style={{ padding: '14px 16px' }}>رسالة الخطأ</th>
                          <th style={{ padding: '14px 16px' }}>الوقت والتاريخ</th>
                          <th style={{ padding: '14px 16px', textAlign: 'center' }}>إجراءات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {errorLogsList
                          .filter(log => {
                            if (errorLevelFilter === 'UNRESOLVED') return !log.isResolved;
                            if (errorLevelFilter === 'RESOLVED') return log.isResolved;
                            return true;
                          })
                          .map((log) => {
                            const isExpanded = expandedLogId === log.id;
                            const isError = (log.statusCode && log.statusCode >= 500) || log.level === 'ERROR';

                            return (
                              <React.Fragment key={log.id}>
                                <tr style={{
                                  borderBottom: '1px solid var(--border-subtle)',
                                  background: log.isResolved ? 'transparent' : 'rgba(239, 68, 68, 0.03)',
                                  transition: 'background 0.2s',
                                }}>
                                  <td style={{ padding: '14px 16px' }}>
                                    <span style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '6px',
                                      padding: '3px 8px',
                                      borderRadius: '6px',
                                      fontSize: '0.75rem',
                                      fontWeight: 800,
                                      background: isError ? 'rgba(239, 68, 68, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                                      color: isError ? '#ef4444' : '#f59e0b',
                                    }}>
                                      {log.statusCode || 500} {log.level}
                                    </span>
                                  </td>
                                  <td style={{ padding: '14px 16px', direction: 'ltr', textAlign: 'left', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                                    <span style={{ fontWeight: 800, color: 'var(--gold-primary)' }}>{log.method || 'GET'}</span>{' '}
                                    <span style={{ color: 'var(--text-secondary)' }}>{log.path || '/'}</span>
                                  </td>
                                  <td style={{ padding: '14px 16px', maxWidth: '320px' }}>
                                    <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.88rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {log.message}
                                    </div>
                                    {log.stack && (
                                      <button
                                        onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                                        style={{
                                          background: 'transparent',
                                          border: 'none',
                                          color: 'var(--gold-primary)',
                                          cursor: 'pointer',
                                          fontSize: '0.75rem',
                                          padding: '2px 0',
                                          fontWeight: 700,
                                        }}
                                      >
                                        {isExpanded ? 'إخفاء التفاصيل الفنية ▴' : 'عرض التفاصيل والـ Stacktrace ▾'}
                                      </button>
                                    )}
                                  </td>
                                  <td style={{ padding: '14px 16px', fontSize: '0.8rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                    {new Date(log.createdAt).toLocaleString('ar-EG', {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </td>
                                  <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                                    <div style={{ display: 'inline-flex', gap: '8px' }}>
                                      <button
                                        onClick={() => handleToggleResolveError(log.id)}
                                        className="btn-ghost"
                                        title={log.isResolved ? 'إعادة الفتح' : 'تعليم كمحلول'}
                                        style={{
                                          padding: '6px 10px',
                                          fontSize: '0.75rem',
                                          color: log.isResolved ? '#10b981' : 'var(--text-muted)',
                                        }}
                                      >
                                        <CheckCircle2 size={16} color={log.isResolved ? '#10b981' : 'currentColor'} />
                                      </button>
                                      <button
                                        onClick={() => handleDeleteErrorLog(log.id)}
                                        className="btn-ghost"
                                        title="حذف السجل"
                                        style={{ padding: '6px 10px', fontSize: '0.75rem', color: '#f87171' }}
                                      >
                                        <Trash2 size={15} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr style={{ background: 'rgba(0,0,0,0.3)', borderBottom: '1px solid var(--border-subtle)' }}>
                                    <td colSpan={5} style={{ padding: '16px' }}>
                                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '8px', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                                        {log.ip && <span><strong>IP:</strong> {log.ip}</span>}
                                        {log.userAgent && <span><strong>User-Agent:</strong> {log.userAgent}</span>}
                                      </div>
                                      <pre style={{
                                        margin: 0,
                                        padding: '12px',
                                        background: 'rgba(0, 0, 0, 0.6)',
                                        borderRadius: '8px',
                                        color: '#f87171',
                                        fontSize: '0.75rem',
                                        fontFamily: 'Consolas, monospace',
                                        whiteSpace: 'pre-wrap',
                                        wordBreak: 'break-all',
                                        maxHeight: '200px',
                                        overflowY: 'auto',
                                        direction: 'ltr',
                                        textAlign: 'left',
                                      }}>
                                        {log.stack || log.message}
                                      </pre>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ════════════════ TAB: APP UPDATES & FEATURE FLAGS ════════════════ */}
          {currentTab === 'updates_features' && (() => {
            const enabledFeaturesCount = appFeatures.filter((f) => f.isEnabled).length;
            const filteredFeatures = appFeatures.filter((f) => {
              if (featureFilterCat !== 'ALL' && f.category !== featureFilterCat) return false;
              if (featureSearch.trim()) {
                const q = featureSearch.trim().toLowerCase();
                return (
                  (f.titleAr || '').toLowerCase().includes(q) ||
                  (f.titleEn || '').toLowerCase().includes(q) ||
                  (f.key || '').toLowerCase().includes(q) ||
                  (f.description || '').toLowerCase().includes(q)
                );
              }
              return true;
            });

            return (
              <div className="fade-in">
                {/* Summary KPIs */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px', marginBottom: '24px' }}>
                  <div className="glass-panel" style={{ padding: '18px 20px' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>أحدث إصدار للتطبيق</div>
                    <div style={{ fontSize: '1.75rem', fontWeight: 900, color: 'var(--gold-primary)', marginTop: '4px' }} className="number-latin">
                      v{appConfig.latestVersion || '1.0.0'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      الحد الأدنى المدعوم: v{appConfig.minSupportedVersion || '1.0.0'}
                    </div>
                  </div>

                  <div className="glass-panel" style={{ padding: '18px 20px', borderColor: appConfig.isUpdateActive ? 'rgba(245, 190, 24, 0.35)' : undefined }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>حالة إشعار التحديث</div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 900, color: appConfig.isUpdateActive ? '#fbbf24' : '#9ca3af', marginTop: '8px' }}>
                      {appConfig.isUpdateActive ? (appConfig.forceUpdate ? 'إجباري ومفعّل 🔒' : 'اختياري ومفعّل 🔔') : 'غير مفعّل ⚪'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                      {appConfig.isUpdateActive ? 'يظهر للمستخدمين ذوي الإصدار الأقدم' : 'لا تظهر نافذة التحديث حالياً'}
                    </div>
                  </div>

                  <div className="glass-panel" style={{ padding: '18px 20px', borderColor: appConfig.maintenanceMode ? 'rgba(239, 68, 68, 0.45)' : 'rgba(16, 185, 129, 0.3)' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>حالة تشغيل التطبيق</div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 900, color: appConfig.maintenanceMode ? '#f87171' : '#34d399', marginTop: '8px' }}>
                      {appConfig.maintenanceMode ? 'وضع الصيانة مفعّل 🛠️' : 'يعمل بشكل طبيعي 🟢'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                      {appConfig.maintenanceMode ? 'جميع الشاشات متوقفة مؤقتاً للصيانة' : 'متاح لجميع المستخدمين'}
                    </div>
                  </div>

                  <div className="glass-panel" style={{ padding: '18px 20px', borderColor: 'rgba(16, 185, 129, 0.3)' }}>
                    <div style={{ fontSize: '0.8rem', color: '#34d399', fontWeight: 700 }}>الخصائص المفعّلة (Features)</div>
                    <div style={{ fontSize: '1.75rem', fontWeight: 900, color: '#34d399', marginTop: '4px' }} className="number-latin">
                      {enabledFeaturesCount} / {appFeatures.length}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>يتم تطبيقها فوراً داخل التطبيق</div>
                  </div>
                </div>

                {/* SECTION 1: APP UPDATES & MAINTENANCE */}
                <div className="glass-panel" style={{ padding: '28px', marginBottom: '28px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
                    <div>
                      <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Smartphone size={22} color="var(--gold-primary)" />
                        <span>إدارة تحديثات التطبيق ووضع الصيانة (Updates & Maintenance)</span>
                      </h3>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', marginTop: '4px' }}>
                        تحكم في رقم الإصدار الأخير، وإشعار التحديث الإجباري أو الاختياري، ووضع الصيانة لمستخدمي Android و iOS.
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleSaveAppConfig}>
                    {/* Quick Mode Switches */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px', marginBottom: '22px' }}>
                      <label style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        padding: '14px 16px',
                        borderRadius: '12px',
                        background: appConfig.isUpdateActive ? 'rgba(245, 190, 24, 0.1)' : 'var(--bg-input)',
                        border: appConfig.isUpdateActive ? '1px solid rgba(245, 190, 24, 0.4)' : '1px solid var(--border-subtle)',
                        cursor: 'pointer',
                      }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#fff' }}>تفعيل تنبيه التحديث</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>إظهار نافذة التحديث للإصدارات الأقدم</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(appConfig.isUpdateActive)}
                          onChange={(e) => setAppConfig({ ...appConfig, isUpdateActive: e.target.checked })}
                          style={{ width: '20px', height: '20px', accentColor: 'var(--gold-primary)', cursor: 'pointer' }}
                        />
                      </label>

                      <label style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        padding: '14px 16px',
                        borderRadius: '12px',
                        background: appConfig.forceUpdate ? 'rgba(245, 158, 11, 0.12)' : 'var(--bg-input)',
                        border: appConfig.forceUpdate ? '1px solid rgba(245, 158, 11, 0.45)' : '1px solid var(--border-subtle)',
                        cursor: 'pointer',
                      }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#fff' }}>تحديث إجباري (Force Update)</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>منع استخدام التطبيق قبل التحديث</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(appConfig.forceUpdate)}
                          onChange={(e) => setAppConfig({ ...appConfig, forceUpdate: e.target.checked })}
                          style={{ width: '20px', height: '20px', accentColor: '#f59e0b', cursor: 'pointer' }}
                        />
                      </label>

                      <label style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        padding: '14px 16px',
                        borderRadius: '12px',
                        background: appConfig.maintenanceMode ? 'rgba(239, 68, 68, 0.12)' : 'var(--bg-input)',
                        border: appConfig.maintenanceMode ? '1px solid rgba(239, 68, 68, 0.45)' : '1px solid var(--border-subtle)',
                        cursor: 'pointer',
                      }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '0.9rem', color: appConfig.maintenanceMode ? '#fca5a5' : '#fff' }}>وضع الصيانة (Maintenance)</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>إيقاف التطبيق مؤقتاً برسالة للعملاء</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(appConfig.maintenanceMode)}
                          onChange={(e) => setAppConfig({ ...appConfig, maintenanceMode: e.target.checked })}
                          style={{ width: '20px', height: '20px', accentColor: '#ef4444', cursor: 'pointer' }}
                        />
                      </label>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '16px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          أحدث إصدار (Latest Version)
                        </label>
                        <input
                          type="text"
                          value={appConfig.latestVersion || ''}
                          onChange={(e) => setAppConfig({ ...appConfig, latestVersion: e.target.value })}
                          placeholder="1.0.0"
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            fontFamily: 'var(--font-mono)',
                            direction: 'ltr',
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          أقل إصدار مدعوم (Min Version)
                        </label>
                        <input
                          type="text"
                          value={appConfig.minSupportedVersion || ''}
                          onChange={(e) => setAppConfig({ ...appConfig, minSupportedVersion: e.target.value })}
                          placeholder="1.0.0"
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            fontFamily: 'var(--font-mono)',
                            direction: 'ltr',
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          عنوان التحديث (Update Title)
                        </label>
                        <input
                          type="text"
                          value={appConfig.updateTitle || ''}
                          onChange={(e) => setAppConfig({ ...appConfig, updateTitle: e.target.value })}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                          }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', marginBottom: '16px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          رابط Google Play (Android)
                        </label>
                        <input
                          type="url"
                          value={appConfig.androidStoreUrl || ''}
                          onChange={(e) => setAppConfig({ ...appConfig, androidStoreUrl: e.target.value })}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.82rem',
                            direction: 'ltr',
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          رابط App Store (iOS)
                        </label>
                        <input
                          type="url"
                          value={appConfig.iosStoreUrl || ''}
                          onChange={(e) => setAppConfig({ ...appConfig, iosStoreUrl: e.target.value })}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.82rem',
                            direction: 'ltr',
                          }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          ملاحظات التحديث (Release Notes)
                        </label>
                        <textarea
                          rows={2}
                          value={appConfig.updateNotes || ''}
                          onChange={(e) => setAppConfig({ ...appConfig, updateNotes: e.target.value })}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            resize: 'vertical',
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          رسالة وضع الصيانة
                        </label>
                        <textarea
                          rows={2}
                          value={appConfig.maintenanceMessage || ''}
                          onChange={(e) => setAppConfig({ ...appConfig, maintenanceMessage: e.target.value })}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            background: 'var(--bg-input)',
                            color: '#fff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            resize: 'vertical',
                          }}
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSavingAppConfig}
                      className="btn-gold"
                      style={{ padding: '11px 24px', fontSize: '0.92rem' }}
                    >
                      <CheckCircle2 size={18} />
                      <span>{isSavingAppConfig ? 'جاري الحفظ...' : 'حفظ إعدادات التحديث والصيانة'}</span>
                    </button>
                  </form>
                </div>

                {/* SECTION 2: FEATURE FLAGS CONTROL */}
                <div className="glass-panel" style={{ padding: '28px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px', marginBottom: '20px' }}>
                    <div>
                      <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Zap size={22} color="var(--gold-primary)" />
                        <span>التحكم في خصائص التطبيق (Feature Flags)</span>
                      </h3>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', marginTop: '4px' }}>
                        فعّل أو عطّل أي خاصية داخل التطبيق لحظياً، أو أضف خصائص جديدة (Feature Flags) للتحكم فيها عن بُعد.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAddFeatureForm(!showAddFeatureForm)}
                      className="btn-gold"
                      style={{ fontSize: '0.88rem', padding: '9px 18px' }}
                    >
                      <PlusCircle size={17} />
                      <span>{showAddFeatureForm ? 'إخفاء النموذج' : 'إضافة خاصية جديدة'}</span>
                    </button>
                  </div>

                  {/* Add Custom Feature Form */}
                  {showAddFeatureForm && (
                    <form
                      onSubmit={handleCreateFeatureFlag}
                      style={{
                        background: 'rgba(245, 190, 24, 0.06)',
                        border: '1px solid rgba(245, 190, 24, 0.3)',
                        borderRadius: '14px',
                        padding: '20px',
                        marginBottom: '22px',
                      }}
                    >
                      <div style={{ fontWeight: 800, color: 'var(--gold-primary)', marginBottom: '14px', fontSize: '0.95rem' }}>
                        إضافة خاصية جديدة (New Feature Flag)
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '14px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            مفتاح الخاصية (Key بالإنجليزية) *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="promo_banner_enabled"
                            value={newFeatureForm.key}
                            onChange={(e) => setNewFeatureForm({ ...newFeatureForm, key: e.target.value })}
                            style={{
                              width: '100%',
                              padding: '10px 12px',
                              background: 'var(--bg-input)',
                              color: '#fff',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              fontFamily: 'var(--font-mono)',
                              direction: 'ltr',
                            }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            اسم الخاصية بالعربية *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="مثال: عروض الصيف بالمتجر"
                            value={newFeatureForm.titleAr}
                            onChange={(e) => setNewFeatureForm({ ...newFeatureForm, titleAr: e.target.value })}
                            style={{
                              width: '100%',
                              padding: '10px 12px',
                              background: 'var(--bg-input)',
                              color: '#fff',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                            }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            اسم الخاصية بالإنجليزية
                          </label>
                          <input
                            type="text"
                            placeholder="Summer Promo Banner"
                            value={newFeatureForm.titleEn}
                            onChange={(e) => setNewFeatureForm({ ...newFeatureForm, titleEn: e.target.value })}
                            style={{
                              width: '100%',
                              padding: '10px 12px',
                              background: 'var(--bg-input)',
                              color: '#fff',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              direction: 'ltr',
                            }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            التصنيف
                          </label>
                          <select
                            value={newFeatureForm.category}
                            onChange={(e) => setNewFeatureForm({ ...newFeatureForm, category: e.target.value })}
                            style={{
                              width: '100%',
                              padding: '10px 12px',
                              background: 'var(--bg-input)',
                              color: '#fff',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                            }}
                          >
                            <option value="CORE">الأساسية (CORE)</option>
                            <option value="STORE">المتجر (STORE)</option>
                            <option value="COMMUNICATION">التواصل (COMMUNICATION)</option>
                            <option value="GENERAL">عام (GENERAL)</option>
                          </select>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '14px', alignItems: 'end', flexWrap: 'wrap' }}>
                        <div style={{ flex: 1, minWidth: '240px' }}>
                          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            وصف الخاصية
                          </label>
                          <input
                            type="text"
                            placeholder="توضيح ما تقوم به هذه الخاصية داخل التطبيق..."
                            value={newFeatureForm.description}
                            onChange={(e) => setNewFeatureForm({ ...newFeatureForm, description: e.target.value })}
                            style={{
                              width: '100%',
                              padding: '10px 12px',
                              background: 'var(--bg-input)',
                              color: '#fff',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                            }}
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={isCreatingFeature}
                          className="btn-gold"
                          style={{ padding: '10px 22px', fontSize: '0.88rem' }}
                        >
                          <PlusCircle size={16} />
                          <span>{isCreatingFeature ? 'جاري الإضافة...' : 'إضافة الخاصية'}</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Filter & Search Bar */}
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {[
                        { key: 'ALL', label: `الكل (${appFeatures.length})` },
                        { key: 'CORE', label: 'الأساسية' },
                        { key: 'STORE', label: 'المتجر' },
                        { key: 'COMMUNICATION', label: 'التواصل' },
                        { key: 'GENERAL', label: 'عام' },
                      ].map((cat) => (
                        <button
                          key={cat.key}
                          type="button"
                          onClick={() => setFeatureFilterCat(cat.key)}
                          className={featureFilterCat === cat.key ? 'btn-gold' : 'btn-ghost'}
                          style={{ fontSize: '0.8rem', padding: '6px 14px', borderRadius: '8px' }}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>

                    <div style={{ position: 'relative', minWidth: '240px' }}>
                      <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', right: '12px', top: '11px' }} />
                      <input
                        type="text"
                        placeholder="ابحث باسم الخاصية أو المفتاح..."
                        value={featureSearch}
                        onChange={(e) => setFeatureSearch(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '9px 36px 9px 14px',
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '8px',
                          color: '#fff',
                          fontSize: '0.84rem',
                        }}
                      />
                    </div>
                  </div>

                  {/* Features Grid */}
                  {filteredFeatures.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                      لا توجد خصائص مطابقة للبحث أو التصنيف المحدد.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
                      {filteredFeatures.map((f) => (
                        <div
                          key={f.id}
                          style={{
                            background: 'var(--bg-card)',
                            border: f.isEnabled ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid var(--border-subtle)',
                            borderRadius: '14px',
                            padding: '18px',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: '12px',
                          }}
                        >
                          <div>
                            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', marginBottom: '8px' }}>
                              <div>
                                <div style={{ fontWeight: 800, fontSize: '1rem', color: '#fff' }}>{f.titleAr}</div>
                                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{f.titleEn}</div>
                              </div>
                              <span className={f.isEnabled ? 'badge badge-active' : 'badge badge-paused'} style={{ fontSize: '0.72rem', whiteSpace: 'nowrap' }}>
                                {f.isEnabled ? 'مفعّل ✅' : 'معطّل ⏸️'}
                              </span>
                            </div>

                            {f.description && (
                              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '10px' }}>
                                {f.description}
                              </p>
                            )}

                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.72rem',
                                background: 'rgba(255,255,255,0.06)',
                                color: 'var(--gold-primary)',
                                padding: '2px 8px',
                                borderRadius: '6px',
                                direction: 'ltr',
                              }}>
                                {f.key}
                              </span>
                              <span style={{
                                fontSize: '0.7rem',
                                background: 'rgba(56, 189, 248, 0.12)',
                                color: '#38bdf8',
                                padding: '2px 8px',
                                borderRadius: '6px',
                                fontWeight: 700,
                              }}>
                                {f.category}
                              </span>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '10px', borderTop: '1px solid var(--border-subtle)' }}>
                            <button
                              type="button"
                              onClick={() => handleToggleFeatureFlag(f)}
                              className={f.isEnabled ? 'btn-ghost' : 'btn-gold'}
                              style={{
                                flex: 1,
                                justifyContent: 'center',
                                fontSize: '0.82rem',
                                padding: '8px 12px',
                                borderRadius: '9px',
                                color: f.isEnabled ? '#f87171' : '#000',
                                borderColor: f.isEnabled ? 'rgba(239, 68, 68, 0.35)' : undefined,
                              }}
                            >
                              {f.isEnabled ? 'تعطيل الخاصية' : 'تفعيل الخاصية الآن'}
                            </button>

                            {!f.isSystem && (
                              <button
                                type="button"
                                onClick={() => handleDeleteFeatureFlag(f)}
                                className="btn-ghost"
                                title="حذف الخاصية"
                                style={{ padding: '8px 10px', color: '#f87171', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </main>

      {/* ════════════════ INTERACTIVE PRINT STUDIO MODAL (ROOT LEVEL) ════════════════ */}
      {isPrintStudioOpen && (
        <div
          className="print-studio-modal"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(5, 7, 10, 0.94)',
            backdropFilter: 'blur(10px)',
            zIndex: 10000,
            overflowY: 'auto',
            padding: '24px 16px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          {/* Sticky Studio Toolbar (Hidden in Print) */}
          <div
            className="no-print print-studio-toolbar"
            style={{
              width: '100%',
              maxWidth: '920px',
              background: 'rgba(20, 26, 40, 0.95)',
              border: '1px solid var(--gold-primary)',
              borderRadius: '16px',
              padding: '16px 22px',
              marginBottom: '20px',
              boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '14px',
              position: 'sticky',
              top: '16px',
              zIndex: 10001,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Printer size={20} color="var(--gold-primary)" />
                <h4 style={{ color: '#fff', fontSize: '1.1rem', fontWeight: 800 }}>
                  محرر الطباعة المباشر • Print Studio
                </h4>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '3px' }}>
                {printStudioTitle} • ({printStudioItems.length} عنصر جاهز للطباعة)
              </p>
            </div>

            {/* Toolbar Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', background: 'rgba(255,255,255,0.06)', borderRadius: '8px', padding: '3px', border: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setPrintColumns(3)}
                  className={printColumns === 3 ? 'btn-gold' : 'btn-ghost'}
                  style={{ fontSize: '0.75rem', padding: '5px 10px', borderRadius: '6px' }}
                >
                  3 أعمدة (A4)
                </button>
                <button
                  type="button"
                  onClick={() => setPrintColumns(2)}
                  className={printColumns === 2 ? 'btn-gold' : 'btn-ghost'}
                  style={{ fontSize: '0.75rem', padding: '5px 10px', borderRadius: '6px' }}
                >
                  عمودين (كروت عريضة)
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPrintShowCutLines(!printShowCutLines)}
                className="btn-ghost"
                style={{ fontSize: '0.78rem', padding: '6px 12px', border: printShowCutLines ? '1px solid var(--gold-primary)' : '1px solid var(--border-subtle)' }}
              >
                ✂️ خطوط القص: {printShowCutLines ? 'مفعّلة' : 'مخفية'}
              </button>

              <button
                type="button"
                onClick={() => setPrintShowHeader(!printShowHeader)}
                className="btn-ghost"
                style={{ fontSize: '0.78rem', padding: '6px 12px', border: printShowHeader ? '1px solid var(--gold-primary)' : '1px solid var(--border-subtle)' }}
              >
                🏢 الترويسة: {printShowHeader ? 'مفعّلة' : 'مخفية'}
              </button>

              {printStudioType === 'stickers' && (
                <>
                  <button
                    type="button"
                    onClick={() => setPrintUseTemplate(!printUseTemplate)}
                    className="btn-ghost"
                    style={{ fontSize: '0.78rem', padding: '6px 12px', border: printUseTemplate ? '1px solid var(--gold-primary)' : '1px solid var(--border-subtle)' }}
                  >
                    🎨 شكل الملصق: {printUseTemplate ? 'التصميم الأصفر الرسمي' : 'أبيض وأسود مبسط'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintShowTagCode(!printShowTagCode)}
                    className="btn-ghost"
                    style={{ fontSize: '0.78rem', padding: '6px 12px', border: printShowTagCode ? '1px solid var(--gold-primary)' : '1px solid var(--border-subtle)' }}
                  >
                    #️⃣ كود الملصق: {printShowTagCode ? 'ظاهر' : 'مخفي'}
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handlePrintStudio}
                disabled={isPrinting}
                className="btn-gold"
                style={{ padding: '8px 20px', fontSize: '0.9rem', fontWeight: 800, gap: '8px', cursor: isPrinting ? 'not-allowed' : 'pointer' }}
              >
                <Printer size={18} />
                <span>{isPrinting ? 'جاري التحضير للطباعة...' : 'طباعة الآن (Print)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsPrintStudioOpen(false)}
                className="btn-ghost"
                style={{ padding: '8px 14px', fontSize: '0.9rem', color: '#f87171' }}
                title="إغلاق المحرر"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* WYSIWYG Print Canvas (Prints to Paper) */}
          <div
            className="printable-area print-studio-canvas"
            style={{
              width: '100%',
              maxWidth: '850px',
              background: '#ffffff',
              color: '#000000',
              borderRadius: '12px',
              padding: '30px',
              boxShadow: '0 12px 48px rgba(0,0,0,0.8)',
              minHeight: '600px',
            }}
          >
            {/* Printable Header */}
            {printShowHeader && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '2px solid #000000',
                paddingBottom: '14px',
                marginBottom: '24px',
              }}>
                <div>
                  <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: '#000', margin: 0 }}>
                    ركنة RAKNA • {printStudioTitle}
                  </h2>
                  <div style={{ fontSize: '0.85rem', color: '#4b5563', marginTop: '4px' }}>
                    {printStudioSubtitle} • التاريخ: {new Date().toLocaleDateString('ar-EG')}
                  </div>
                </div>
                <div style={{ textAlign: 'left', fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: '#374151' }}>
                  <div>TOTAL: {printStudioItems.length} UNITS</div>
                  <div style={{ fontWeight: 800 }}>VERITAG SYSTEM</div>
                </div>
              </div>
            )}

            {/* Printable Grid */}
            <div className={`print-sheet-grid cols-${printColumns}`}>
              {printStudioType === 'stickers' ? (
                printStudioItems.map((t) => (
                  <div
                    key={t.id || t.tagCode}
                    className="print-sticker-card"
                    style={{
                      border: printShowCutLines ? '1.5px dashed #000000' : '1px solid #d1d5db',
                      padding: printUseTemplate ? '10px' : '16px',
                      textAlign: 'center',
                      borderRadius: '10px',
                      background: '#ffffff',
                      backgroundColor: '#ffffff',
                      color: '#000000',
                      pageBreakInside: 'avoid',
                      breakInside: 'avoid',
                      boxShadow: 'none',
                    }}
                  >
                    {printUseTemplate ? (
                      <>
                        <StickerTemplateVisual tag={t} />
                        {printShowTagCode && (
                          <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px', fontSize: '0.78rem', fontWeight: 800, color: '#000000' }}>
                            <span className="tag-code" style={{ fontSize: '0.9rem', fontWeight: 900 }}>{t.tagCode}</span>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: '#374151' }}>
                              {t.hasNfc === false ? 'QR ONLY' : 'NFC + QR'}
                            </span>
                          </div>
                        )}
                        {t.hasNfc !== false && t.secretToken && (
                          <div style={{ marginTop: '4px', padding: '0 4px', fontFamily: 'var(--font-mono)', fontSize: '0.52rem', fontWeight: 700, color: '#111827', wordBreak: 'break-all', lineHeight: 1.25, textAlign: 'center', direction: 'ltr' }}>
                            {`https://rakna.tech/t/${t.secretToken}`}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div style={{ fontSize: '0.72rem', color: '#000000', fontWeight: 900, letterSpacing: '1px', marginBottom: '8px' }}>
                          RAKNA VERITAG™
                        </div>
                        <div
                          className="qr-box"
                          style={{
                            background: '#ffffff',
                            backgroundColor: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            margin: '0 auto 8px auto',
                          }}
                          dangerouslySetInnerHTML={{
                            __html: (t.qrCodeSvg || '')
                              .replace('<svg ', '<svg width="128" height="128" style="display:block;width:128px;height:128px;fill:#000000;" ')
                          }}
                        />
                        <div style={{ fontWeight: 900, fontSize: '1.25rem', color: '#000000' }} className="tag-code">
                          {t.tagCode}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#000000', fontWeight: 700, marginTop: '4px' }}>
                          {t.tagType === 'TRUNK_BADGE' ? 'ملصق شنطة مدرع' : 'ملصق زجاج نانو'} • {t.hasNfc === false ? 'QR فقط' : 'NFC + QR'}
                        </div>
                        {t.hasNfc === false ? (
                          <div style={{ fontSize: '0.65rem', color: '#374151', fontFamily: 'var(--font-mono)', marginTop: '6px', fontWeight: 700 }}>
                            QR ONLY • RAKNA VERITAG
                          </div>
                        ) : (
                          <div style={{ fontSize: '0.52rem', color: '#1f2937', fontFamily: 'var(--font-mono)', marginTop: '6px', fontWeight: 600, wordBreak: 'break-all', lineHeight: 1.25 }}>
                            {t.secretToken ? `https://rakna.tech/t/${t.secretToken}` : ''}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ))
              ) : (
                printStudioItems.map((c) => (
                  <div
                    key={c.id || c.code}
                    className="print-activation-card"
                    style={{
                      border: printShowCutLines ? '2px dashed #000000' : '2px solid #000000',
                      padding: '20px',
                      textAlign: 'center',
                      borderRadius: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1.5px solid #000000', paddingBottom: '8px', marginBottom: '12px' }}>
                      <span style={{ fontWeight: 900, color: '#000000', fontSize: '1.05rem' }}>🚗 ركنة RAKNA</span>
                      <span style={{ fontSize: '0.75rem', border: '1px solid #000000', padding: '2px 8px', borderRadius: '4px', fontWeight: 800 }}>
                        كرت تفعيل باكدج
                      </span>
                    </div>
                    <div style={{ fontSize: '0.85rem', color: '#1f2937', fontWeight: 700, marginBottom: '6px' }}>
                      كود التفعيل السري المخصص للعلبة:
                    </div>
                    <div className="act-code-box" style={{
                      background: '#f3f4f6',
                      border: '2px dashed #000000',
                      color: '#000000',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '1.45rem',
                      fontWeight: 900,
                      letterSpacing: '2px',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      margin: '10px 0',
                    }}>
                      {c.code}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#374151', lineHeight: '1.6', marginTop: '10px', textAlign: 'right' }}>
                      • <b>الخطوة 1:</b> امسح رمز الـ QR الموجود على ملصق سيارتك.<br />
                      • <b>الخطوة 2:</b> ادخل هذا الكود داخل تطبيق ركنة لإتمام الحماية.<br />
                      ⚠️ <i>احتفظ بهذه البطاقة ولا تكشف الكود إلا عند التفعيل.</i>
                    </div>
                    <div style={{ fontSize: '0.68rem', color: '#6b7280', marginTop: '10px', borderTop: '1px solid #e5e7eb', paddingTop: '6px', textAlign: 'center', fontFamily: 'var(--font-mono)' }}>
                      BATCH: {c.batchNumber || 'BATCH-ACT'} • ONE TIME ACTIVATION
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ════════════════ SHIPPING SLIP & WAYBILL PRINT MODAL (ROOT LEVEL) ════════════════ */}
      {isShippingSlipOpen && selectedOrderForShipping && (
        <div
          className="shipping-slip-modal"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(5, 7, 10, 0.94)',
            backdropFilter: 'blur(10px)',
            zIndex: 10000,
            overflowY: 'auto',
            padding: '24px 16px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          {/* Toolbar (Hidden in Print) */}
          <div
            className="no-print shipping-slip-toolbar"
            style={{
              width: '100%',
              maxWidth: '820px',
              background: 'rgba(20, 26, 40, 0.95)',
              border: '1px solid var(--gold-primary)',
              borderRadius: '16px',
              padding: '16px 22px',
              marginBottom: '20px',
              boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '14px',
              position: 'sticky',
              top: '16px',
              zIndex: 10001,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Truck size={22} color="var(--gold-primary)" />
              <div>
                <h4 style={{ color: '#fff', fontSize: '1.05rem', fontWeight: 800, margin: 0 }}>
                  بوليصة شحن وتوصيل طلب COD • {selectedOrderForShipping.orderNumber}
                </h4>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', margin: '2px 0 0' }}>
                  العميل: {selectedOrderForShipping.recipientName} • المحافظة: {selectedOrderForShipping.governorate}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => handleCopyShippingDetails(selectedOrderForShipping)}
                className="btn-ghost"
                style={{ padding: '8px 14px', fontSize: '0.85rem', gap: '6px' }}
                title="نسخ نص بيانات الشحن للواتساب"
              >
                <Copy size={16} />
                <span>نسخ للواتساب</span>
              </button>

              <button
                type="button"
                onClick={handlePrintShippingSlip}
                disabled={isPrinting}
                className="btn-gold"
                style={{ padding: '8px 20px', fontSize: '0.9rem', fontWeight: 800, gap: '8px', cursor: isPrinting ? 'not-allowed' : 'pointer' }}
              >
                <Printer size={18} />
                <span>{isPrinting ? 'جاري التحضير للطباعة...' : 'طباعة البوليصة الآن (Print)'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsShippingSlipOpen(false);
                  setSelectedOrderForShipping(null);
                }}
                className="btn-ghost"
                style={{ padding: '8px 14px', fontSize: '0.9rem', color: '#f87171' }}
                title="إغلاق"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Printable Waybill Sheet (Pure White Background & Black Text - ZERO EMOJIS) */}
          <div
            className="printable-area shipping-waybill-canvas"
            style={{
              width: '100%',
              maxWidth: '750px',
              background: '#ffffff',
              backgroundColor: '#ffffff',
              color: '#000000',
              borderRadius: '12px',
              padding: '28px',
              border: '2px solid #000000',
              boxShadow: '0 12px 48px rgba(0,0,0,0.8)',
              direction: 'rtl',
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2.5px solid #000000', paddingBottom: '14px', marginBottom: '18px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '1.4rem', fontWeight: 900, color: '#000000' }}>ركنة RAKNA</span>
                  <span style={{ fontSize: '0.8rem', background: '#000000', color: '#ffffff', padding: '3px 8px', borderRadius: '4px', fontWeight: 800 }}>
                    بوليصة شحن وتوصيل
                  </span>
                </div>
                <div style={{ fontSize: '0.82rem', color: '#000000', marginTop: '4px', fontWeight: 600 }}>
                  منظومة حماية المركبات والتواصل الذكي • إشعار تسليم COD
                </div>
              </div>
              <div style={{ textAlign: 'left', direction: 'ltr' }}>
                <div style={{ fontSize: '1.2rem', fontWeight: 900, fontFamily: 'monospace', color: '#000000', letterSpacing: '1px' }}>
                  {selectedOrderForShipping.orderNumber}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#333333', fontWeight: 600 }}>
                  تاريخ الطلب: {new Date(selectedOrderForShipping.createdAt || Date.now()).toLocaleDateString('ar-EG')}
                </div>
              </div>
            </div>

            {/* Grid: Sender & Recipient Info */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '18px' }}>
              {/* Recipient Info (To) */}
              <div style={{ border: '2px solid #000000', borderRadius: '8px', padding: '12px', background: '#ffffff' }}>
                <div style={{ fontWeight: 900, fontSize: '0.95rem', borderBottom: '1.5px solid #000000', paddingBottom: '6px', marginBottom: '8px', color: '#000000' }}>
                  بيانات المستلم (العميل)
                </div>
                <div style={{ fontSize: '0.88rem', marginBottom: '5px', color: '#000000' }}>
                  <b>الاسم:</b> <span style={{ fontWeight: 800, fontSize: '0.95rem' }}>{selectedOrderForShipping.recipientName}</span>
                </div>
                <div style={{ fontSize: '0.88rem', marginBottom: '5px', color: '#000000' }}>
                  <b>الهاتف:</b> <span style={{ fontWeight: 900, fontFamily: 'monospace', fontSize: '1rem', direction: 'ltr', display: 'inline-block' }}>{selectedOrderForShipping.phone}</span>
                </div>
                <div style={{ fontSize: '0.88rem', marginBottom: '5px', color: '#000000' }}>
                  <b>المحافظة:</b> <span style={{ fontWeight: 800 }}>{selectedOrderForShipping.governorate}</span>
                </div>
                <div style={{ fontSize: '0.85rem', color: '#000000', lineHeight: 1.5 }}>
                  <b>العنوان التفصيلي:</b> {selectedOrderForShipping.addressDetails}
                </div>
              </div>

              {/* Sender Info (From) */}
              <div style={{ border: '1.5px solid #000000', borderRadius: '8px', padding: '12px', background: '#f9fafb' }}>
                <div style={{ fontWeight: 900, fontSize: '0.95rem', borderBottom: '1.5px solid #000000', paddingBottom: '6px', marginBottom: '8px', color: '#000000' }}>
                  بيانات الراسل (المتجر)
                </div>
                <div style={{ fontSize: '0.85rem', marginBottom: '5px', color: '#000000' }}>
                  <b>الراسل:</b> شركة ركنة الذكية (RAKNA Tech)
                </div>
                <div style={{ fontSize: '0.85rem', marginBottom: '5px', color: '#000000' }}>
                  <b>خدمة العملاء:</b> دعم متجر وتطبيق ركنة الرسمي
                </div>
                <div style={{ fontSize: '0.85rem', marginBottom: '5px', color: '#000000' }}>
                  <b>الموقع الإلكتروني:</b> rakna.tech
                </div>
                <div style={{ fontSize: '0.8rem', color: '#374151', marginTop: '6px', lineHeight: 1.4 }}>
                  <b>طبيعة الشحنة:</b> ملصقات ذكية مشفرة لحماية السيارات وكروت تفعيل
                </div>
              </div>
            </div>

            {/* Package Contents Table */}
            <div style={{ border: '1.5px solid #000000', borderRadius: '8px', overflow: 'hidden', marginBottom: '18px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                <thead>
                  <tr style={{ background: '#f3f4f6', borderBottom: '1.5px solid #000000', fontSize: '0.85rem', color: '#000000' }}>
                    <th style={{ padding: '8px 12px' }}>م</th>
                    <th style={{ padding: '8px 12px' }}>المنتج / محتويات الطرد</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center' }}>الكمية</th>
                    <th style={{ padding: '8px 12px', textAlign: 'left' }}>سعر الوحدة</th>
                    <th style={{ padding: '8px 12px', textAlign: 'left' }}>الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedOrderForShipping.items && selectedOrderForShipping.items.length > 0 ? (
                    selectedOrderForShipping.items.map((it, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid #e5e7eb', fontSize: '0.85rem', color: '#000000' }}>
                        <td style={{ padding: '8px 12px', fontWeight: 700 }}>{idx + 1}</td>
                        <td style={{ padding: '8px 12px', fontWeight: 800 }}>{it.productName || 'ملصق ركنة الذكي'}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 900 }}>{it.quantity || 1}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'left', fontFamily: 'monospace' }}>{it.unitPrice || selectedOrderForShipping.totalPrice} EGP</td>
                        <td style={{ padding: '8px 12px', textAlign: 'left', fontFamily: 'monospace', fontWeight: 800 }}>
                          {(it.unitPrice ? it.unitPrice * (it.quantity || 1) : selectedOrderForShipping.totalPrice)} EGP
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr style={{ fontSize: '0.85rem', color: '#000000' }}>
                      <td style={{ padding: '8px 12px', fontWeight: 700 }}>1</td>
                      <td style={{ padding: '8px 12px', fontWeight: 800 }}>ملصق حماية المركبات ركنة (Tag)</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 900 }}>1</td>
                      <td style={{ padding: '8px 12px', textAlign: 'left', fontFamily: 'monospace' }}>{selectedOrderForShipping.totalPrice} EGP</td>
                      <td style={{ padding: '8px 12px', textAlign: 'left', fontFamily: 'monospace', fontWeight: 800 }}>{selectedOrderForShipping.totalPrice} EGP</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Big COD Cash Collection Banner (NO EMOJIS) */}
            <div style={{
              border: '2.5px solid #000000',
              borderRadius: '10px',
              padding: '14px 18px',
              background: '#f9fafb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '18px',
            }}>
              <div>
                <div style={{ fontSize: '0.9rem', fontWeight: 900, color: '#000000' }}>
                  المبلغ المطلوب تحصيله نقداً عند الاستلام (COD):
                </div>
                <div style={{ fontSize: '0.78rem', color: '#374151', marginTop: '2px' }}>
                  طريقة الدفع: الدفع عند الاستلام • شامل مصاريف الشحن والتوصيل
                </div>
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '1.75rem', fontWeight: 900, color: '#000000', fontFamily: 'monospace', letterSpacing: '1px' }}>
                  {selectedOrderForShipping.totalPrice} EGP
                </div>
              </div>
            </div>

            {/* Courier Instructions & Signatures (NO EMOJIS) */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '14px', borderTop: '1.5px dashed #000000', paddingTop: '12px' }}>
              <div style={{ fontSize: '0.78rem', color: '#1f2937', lineHeight: 1.6 }}>
                <b>تعليمات هامة لمندوب شركة الشحن:</b><br />
                • يرجى الاتصال بالعميل قبل التحرك للتسليم للتأكد من تواجده بالعنوان.<br />
                • لا يُسمح بفتح الطرد أو العبث بالملصق الأمني إلا بعد تحصيل كامل المبلغ.<br />
                • في حال تعذر الوصول، يرجى إعادة المحاولة أو التواصل مع خدمة العملاء.
              </div>
              <div style={{ borderRight: '1.5px dashed #000000', paddingRight: '14px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div style={{ fontSize: '0.8rem', color: '#000000' }}>
                  <b>توقيع مستلم الشحنة:</b> ..............................
                </div>
                <div style={{ fontSize: '0.8rem', color: '#000000', marginTop: '8px' }}>
                  <b>توقيع وتاريخ المندوب:</b> ..............................
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ──────────────── نافذة إرسال إشعار عام لكافة المستخدمين ──────────────── */}
      {broadcastModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(5px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: '20px',
        }}>
          <div style={{
            background: 'var(--bg-card)',
            border: '1px solid rgba(245, 190, 24, 0.4)',
            borderRadius: '20px',
            width: '100%',
            maxWidth: '540px',
            padding: '28px',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6), var(--shadow-gold)',
            position: 'relative',
          }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  background: 'rgba(245, 190, 24, 0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  <Megaphone size={22} color="var(--gold-primary)" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    إرسال إشعار عام للكل
                  </h3>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    سيصل الإشعار كـ Push Notification مباشر على هواتف جميع المستخدمين 📲
                  </div>
                </div>
              </div>
              <button
                onClick={() => setBroadcastModalOpen(false)}
                disabled={isSendingBroadcast}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  padding: '6px',
                  borderRadius: '8px',
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSendBroadcast}>
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                  عنوان الإشعار (Title):
                </label>
                <input
                  type="text"
                  placeholder="مثال: تحديث هام بخصوص خدمة ركنة 🚗"
                  value={broadcastForm.title}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, title: e.target.value })}
                  disabled={isSendingBroadcast}
                  required
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-primary)',
                    color: 'var(--text-primary)',
                    fontSize: '0.92rem',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ marginBottom: '22px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                  نص الإشعار (Message Body):
                </label>
                <textarea
                  rows={4}
                  placeholder="اكتب رسالتك لجميع مستخدمي التطبيق هنا بالتفصيل..."
                  value={broadcastForm.message}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, message: e.target.value })}
                  disabled={isSendingBroadcast}
                  required
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-primary)',
                    color: 'var(--text-primary)',
                    fontSize: '0.92rem',
                    outline: 'none',
                    boxSizing: 'border-box',
                    resize: 'vertical',
                    fontFamily: 'inherit',
                  }}
                />
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setBroadcastModalOpen(false)}
                  disabled={isSendingBroadcast}
                  style={{
                    padding: '11px 20px',
                    borderRadius: '12px',
                    border: '1px solid var(--border-subtle)',
                    background: 'transparent',
                    color: 'var(--text-secondary)',
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontSize: '0.9rem',
                  }}
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSendingBroadcast || !broadcastForm.title.trim() || !broadcastForm.message.trim()}
                  style={{
                    padding: '11px 24px',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'var(--gold-primary)',
                    color: '#000',
                    fontWeight: 800,
                    cursor: 'pointer',
                    fontSize: '0.92rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: 'var(--shadow-gold)',
                    opacity: isSendingBroadcast ? 0.7 : 1,
                  }}
                >
                  <Send size={16} />
                  <span>{isSendingBroadcast ? 'جاري الإرسال للجميع...' : 'إرسال الإشعار الآن 🚀'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}