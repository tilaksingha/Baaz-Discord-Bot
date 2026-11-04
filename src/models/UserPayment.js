const mongoose = require("mongoose");

// Each Discord user's own UPI ID for personal QR generation.
// Anyone can set theirs via /paysetup — payments are NOT owner-limited.
const UserPaymentSchema = new mongoose.Schema({
    userId: { type: String, required: true, unique: true },
    upiId: { type: String, required: true },
    updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("UserPayment", UserPaymentSchema);
