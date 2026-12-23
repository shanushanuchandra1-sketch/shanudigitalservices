require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const Razorpay = require("razorpay");
const crypto = require("crypto");
const path = require("path");

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api/", rateLimit({ windowMs: 15 * 60 * 1000, limit: 150 }));

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "development-only-change-this-secret";
const utiEnabled = process.env.UTI_INTEGRATION_ENABLED === "true";

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, required: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ["admin", "distributor", "retailer", "customer"], default: "customer" },
  status: { type: String, enum: ["pending", "active", "blocked"], default: "pending" },
  businessName: String,
  createdAt: { type: Date, default: Date.now }
});
const applicationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  service: { type: String, required: true },
  applicantName: { type: String, required: true },
  phone: String,
  notes: String,
  status: { type: String, enum: ["submitted", "under_review", "awaiting_authorization", "approved", "rejected"], default: "submitted" },
  createdAt: { type: Date, default: Date.now }
});
const paymentSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  purpose: String,
  amountPaise: Number,
  currency: { type: String, default: "INR" },
  gatewayOrderId: String,
  gatewayPaymentId: String,
  status: { type: String, enum: ["created", "paid", "failed"], default: "created" },
  createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model("User", userSchema);
const Application = mongoose.model("Application", applicationSchema);
const Payment = mongoose.model("Payment", paymentSchema);

function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Please log in." });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { return res.status(401).json({ error: "Session expired. Please log in again." }); }
}
function allow(...roles) {
  return (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ error: "Access denied." });
}
function safeUser(u) {
  return { id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role, status: u.status, businessName: u.businessName };
}

app.get("/api/health", (req, res) => res.json({ ok: true, service: "SHANU DIGITAL SERVICES", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected", utiIntegration: utiEnabled ? "enabled" : "pending-authorization" }));

app.post("/api/register", async (req, res) => {
  try {
    const { name, email, phone, password, role, businessName } = req.body;
    if (!name || !email || !phone || !password) return res.status(400).json({ error: "Name, email, phone and password are required." });
    if (String(password).length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
    const wantedRole = ["distributor", "retailer", "customer"].includes(role) ? role : "customer";
    if (await User.findOne({ email: String(email).toLowerCase() })) return res.status(409).json({ error: "This email is already registered." });
    const user = await User.create({ name, email, phone, password: await bcrypt.hash(password, 12), role: wantedRole, businessName, status: "pending" });
    res.status(201).json({ message: "Registration received. Your account is pending admin verification.", user: safeUser(user) });
  } catch (e) { res.status(500).json({ error: "Could not register. Please check your details." }); }
});

app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: String(email || "").toLowerCase() });
    if (!user || !(await bcrypt.compare(password || "", user.password))) return res.status(401).json({ error: "Invalid email or password." });
    if (user.status === "blocked") return res.status(403).json({ error: "Account blocked. Contact support." });
    const token = jwt.sign({ id: user._id.toString(), role: user.role }, JWT_SECRET, { expiresIn: "12h" });
    res.json({ token, user: safeUser(user) });
  } catch { res.status(500).json({ error: "Login failed." }); }
});

app.get("/api/me", auth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: "Account not found." });
  res.json({ user: safeUser(user) });
});

app.post("/api/applications", auth, async (req, res) => {
  try {
    const { service, applicantName, phone, notes } = req.body;
    if (!service || !applicantName) return res.status(400).json({ error: "Service and applicant name are required." });
    const appn = await Application.create({ user: req.user.id, service, applicantName, phone, notes, status: service.toLowerCase().includes("uti") && !utiEnabled ? "awaiting_authorization" : "submitted" });
    res.status(201).json({ message: "Application submitted.", application: appn });
  } catch { res.status(500).json({ error: "Could not submit application." }); }
});

app.get("/api/applications", auth, async (req, res) => {
  const query = req.user.role === "admin" ? {} : { user: req.user.id };
  res.json({ applications: await Application.find(query).populate("user", "name email phone").sort({ createdAt: -1 }).limit(300) });
});

app.get("/api/admin/overview", auth, allow("admin"), async (req, res) => {
  const [users, distributors, retailers, applications, pending, payments] = await Promise.all([
    User.countDocuments(), User.countDocuments({ role: "distributor" }), User.countDocuments({ role: "retailer" }),
    Application.countDocuments(), Application.countDocuments({ status: { $in: ["submitted", "under_review", "awaiting_authorization"] } }),
    Payment.aggregate([{ $match: { status: "paid" } }, { $group: { _id: null, totalPaise: { $sum: "$amountPaise" } } }])
  ]);
  res.json({ users, distributors, retailers, applications, pending, paidAmountRupees: (payments[0]?.totalPaise || 0) / 100 });
});

app.get("/api/admin/users", auth, allow("admin"), async (req, res) => {
  const users = await User.find().select("-password").sort({ createdAt: -1 }).limit(500);
  res.json({ users });
});
app.patch("/api/admin/users/:id", auth, allow("admin"), async (req, res) => {
  const { status, role } = req.body;
  const update = {};
  if (["pending", "active", "blocked"].includes(status)) update.status = status;
  if (["distributor", "retailer", "customer"].includes(role)) update.role = role;
  const user = await User.findByIdAndUpdate(req.params.id, update, { new: true }).select("-password");
  if (!user) return res.status(404).json({ error: "User not found." });
  res.json({ user });
});
app.patch("/api/admin/applications/:id", auth, allow("admin"), async (req, res) => {
  const { status } = req.body;
  if (!["submitted", "under_review", "awaiting_authorization", "approved", "rejected"].includes(status)) return res.status(400).json({ error: "Invalid status." });
  const item = await Application.findByIdAndUpdate(req.params.id, { status }, { new: true });
  if (!item) return res.status(404).json({ error: "Application not found." });
  res.json({ application: item });
});

app.post("/api/payments/order", auth, async (req, res) => {
  try {
    const { amountRupees, purpose } = req.body;
    const amountPaise = Math.round(Number(amountRupees) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise < 100 || amountPaise > 10000000) return res.status(400).json({ error: "Enter a valid amount between ₹1 and ₹100,000." });
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return res.status(503).json({ error: "Payment gateway is not configured yet. Admin must add verified Razorpay credentials." });
    const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
    const order = await razorpay.orders.create({ amount: amountPaise, currency: process.env.RAZORPAY_CURRENCY || "INR", receipt: "sds_" + Date.now() });
    await Payment.create({ user: req.user.id, purpose: purpose || "Service payment", amountPaise, gatewayOrderId: order.id });
    res.json({ orderId: order.id, amount: order.amount, currency: order.currency, keyId: process.env.RAZORPAY_KEY_ID });
  } catch { res.status(500).json({ error: "Could not create payment order." }); }
});
app.post("/api/payments/verify", auth, async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "").update(razorpay_order_id + "|" + razorpay_payment_id).digest("hex");
    if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(razorpay_signature || "")))) return res.status(400).json({ error: "Payment signature verification failed." });
    const payment = await Payment.findOneAndUpdate({ gatewayOrderId: razorpay_order_id, user: req.user.id }, { gatewayPaymentId: razorpay_payment_id, status: "paid" }, { new: true });
    if (!payment) return res.status(404).json({ error: "Payment order not found." });
    res.json({ message: "Payment verified.", payment });
  } catch { res.status(400).json({ error: "Payment verification failed." }); }
});
app.get("/api/payments/history", auth, async (req, res) => {
  const query = req.user.role === "admin" ? {} : { user: req.user.id };
  res.json({ payments: await Payment.find(query).sort({ createdAt: -1 }).limit(300) });
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

async function start() {
  if (!process.env.MONGODB_URI) {
    console.error("Missing MONGODB_URI. Copy .env.example to .env and configure MongoDB.");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);
  const adminEmail = String(process.env.ADMIN_EMAIL || "").toLowerCase();
  if (adminEmail && process.env.ADMIN_PASSWORD) {
    const existing = await User.findOne({ email: adminEmail });
    if (!existing) await User.create({
      name: process.env.ADMIN_NAME || "Shanu Admin", email: adminEmail, phone: "0000000000",
      password: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12), role: "admin", status: "active"
    });
  }
  app.listen(PORT, "0.0.0.0", () => console.log(`SHANU DIGITAL SERVICES running on port ${PORT}`));
}
start().catch(err => { console.error("Startup error:", err.message); process.exit(1); });
