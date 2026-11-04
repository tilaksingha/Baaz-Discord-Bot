const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  orderId: { type: String, required: true, unique: true },
  userId: { type: String, required: true }, // Discord User ID
  amount: { type: Number, required: true },
  currency: { type: String, required: true, default: 'INR' },
  method: { type: String, enum: ['razorpay', 'paypal', 'nowpayments', 'manual'], required: true },
  status: { type: String, enum: ['pending', 'success', 'failed', 'expired', 'review'], default: 'pending' },
  paymentId: { type: String }, // Provider's payment ID
  proof: { type: String }, // For manual verification (screenshot or transaction link)
  approvedBy: { type: String }, // Admin Discord ID
  rejectionReason: { type: String },
  providerOrderId: { type: String }, // For Razorpay/PayPal
  invoiceUrl: { type: String },
  cryptoAddress: { type: String }, // For NOWPayments
  expiresAt: { type: Date, required: true },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  completedAt: { type: Date },
}, { timestamps: true });

// Index for expiration cleanup
paymentSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Payment', paymentSchema);
