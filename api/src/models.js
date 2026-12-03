import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Every API response carries one identifier shape: `id` (string). Never `_id`.
const jsonOpts = {
  timestamps: true,
  toJSON: {
    transform: (doc, ret) => {
      delete ret.passwordHash; delete ret.totpSecret; delete ret.recoveryHashes; delete ret.resetCodeHash; delete ret.metaToken; delete ret.totpLastStep; delete ret.tokenVersion;
      if (ret._id !== undefined) {
        ret.id = String(ret._id);
        delete ret._id;
      }
      return ret;
    },
  },
};

const sellerSchema = new Schema(
  {
    storeName: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    phone: { type: String, default: '' },
    bio: { type: String, default: '' },
    shippingFee: { type: Number, default: 50 },
    orderSeq: { type: Number, default: 1000 },
    whatsappMode: { type: String, enum: ['link', 'simulated', 'meta'], default: 'link' },
    plan: { type: String, enum: ['free', 'pro'], default: 'free' },
    proUntil: Date,
    resetCodeHash: { type: String, default: '' },
    resetCodeExpires: Date,
    resetAttempts: { type: Number, default: 0 },
    metaPhoneNumberId: { type: String, default: '' },
    metaToken: { type: String, default: '' },
    totpSecret: { type: String, default: '' },
    totpEnabled: { type: Boolean, default: false },
    totpLastStep: { type: Number, default: 0 },
    tokenVersion: { type: Number, default: 0 },
    role: { type: String, enum: ['seller', 'admin'], default: 'seller', index: true },
    recoveryHashes: { type: [String], default: [] },
    aiMonth: { type: String, default: '' },
    aiCount: { type: Number, default: 0 },
    adsMonth: { type: String, default: '' },
    adsCount: { type: Number, default: 0 },
    exportMonth: { type: String, default: '' },
    exportCount: { type: Number, default: 0 },
  },
  jsonOpts
);

const productSchema = new Schema(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    price: { type: Number, required: true, min: 0 },
    stock: { type: Number, default: 0, min: 0 },
    options: { type: [String], default: [] },
    image: { type: String, default: '' }, // data URL or remote URL
    active: { type: Boolean, default: true },
  },
  jsonOpts
);

const orderItemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product' },
    title: String,
    price: Number,
    qty: Number,
    variant: { type: String, default: '' },
  },
  { _id: false }
);

const orderSchema = new Schema(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },
    orderNumber: { type: Number, required: true },
    customerName: { type: String, required: true },
    customerPhone: { type: String, required: true },
    customerAddress: { type: String, default: '' },
    governorate: { type: String, default: '' },
    note: { type: String, default: '' },
    items: { type: [orderItemSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    shipping: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    paymentMethod: { type: String, enum: ['cod', 'instapay', 'vodafone_cash'], default: 'cod' },
    status: {
      type: String,
      enum: ['new', 'confirmed', 'cancelled', 'shipped', 'delivered', 'returned'],
      default: 'new',
      index: true,
    },
    stockRestored: { type: Boolean, default: false },
    confirmedAt: Date,
    cancelledAt: Date,
  },
  jsonOpts
);
orderSchema.index({ sellerId: 1, orderNumber: 1 }, { unique: true });

const messageSchema = new Schema(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', index: true },
    direction: { type: String, enum: ['out', 'in'], required: true },
    phone: { type: String, default: '' },
    body: { type: String, default: '' },
    kind: { type: String, default: 'text' },
    provider: { type: String, default: 'simulated' },
    simulated: { type: Boolean, default: true },
    status: { type: String, default: 'sent' }, // sent | ready (wa.me link waiting) | received | failed
    error: { type: String, default: '' },
    link: { type: String, default: '' }, // wa.me click-to-send URL
    sentAt: Date,
  },
  jsonOpts
);

export const Seller = model('Seller', sellerSchema);
export const Product = model('Product', productSchema);
export const Order = model('Order', orderSchema);
export const Message = model('Message', messageSchema);

const upgradeRequestSchema = new Schema(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },
    plan: { type: String, enum: ['monthly', 'yearly'], default: 'monthly' },
    price: { type: Number, default: 0 },
    note: { type: String, default: '' },
    image: { type: String, default: '' }, // data URL, admin-only
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    decidedAt: Date,
  },
  jsonOpts
);

export const UpgradeRequest = model('UpgradeRequest', upgradeRequestSchema);

const adminAuditSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, index: true },
    actorEmail: { type: String, default: '' },
    action: { type: String, required: true, index: true }, // login_success, login_fail, approve, reject, bootstrap, 2fa_enabled
    targetId: { type: String, default: '' },
    targetEmail: { type: String, default: '' },
    detail: { type: String, default: '' },
    ip: { type: String, default: '' },
    ua: { type: String, default: '' },
  },
  jsonOpts
);
adminAuditSchema.index({ createdAt: -1 });
export const AdminAudit = model('AdminAudit', adminAuditSchema);

const planConfigSchema = new Schema(
  { key: { type: String, unique: true, required: true }, plans: { type: Schema.Types.Mixed, default: {} } },
  jsonOpts
);
export const PlanConfig = model('PlanConfig', planConfigSchema);
