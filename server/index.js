const fs = require("fs");
const path = require("path");

// Load server/.env or project-root .env; shell environment values take precedence.
for (const envFile of [path.join(__dirname, ".env"), path.join(__dirname, "..", ".env")]) {
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
      }
    }
  }
}

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { read, write } = require("./store");


const app = express();

const PORT = Number(process.env.PORT) || 5000;
const SECRET =
  process.env.JWT_SECRET || "local-demo-secret-change-before-deploy";

if (SECRET === "local-demo-secret-change-before-deploy") {
  console.warn("WARNING: Change JWT_SECRET before production deployment.");
}

// ------------------------------------
// CORS CONFIGURATION
// ------------------------------------

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  "https://a-cap-wallet.vercel.app",
  ...(process.env.CLIENT_ORIGIN || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
];

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Origin not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
  })
);

const jsonParser = express.json({ limit: "20kb" });

app.use((req, res, next) => {
  if (
    req.body &&
    typeof req.body === "object" &&
    !Buffer.isBuffer(req.body)
  ) {
    return next();
  }

  return jsonParser(req, res, next);
});

// ------------------------------------
// COMMON HELPERS
// ------------------------------------

const id = (prefix) =>
  `${prefix}_${crypto.randomBytes(8).toString("hex")}`;

const reference = (prefix) =>
  `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

const safeUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  balance: user.balance,
});

const fail = (res, message, status = 400) => {
  return res.status(status).json({ success: false, message });
};

function getDatabase() {
  const db = read();

  if (!Array.isArray(db.users)) db.users = [];
  if (!Array.isArray(db.transactions)) db.transactions = [];

  return db;
}

// ------------------------------------
// JWT AUTHENTICATION
// ------------------------------------

function tokenFor(user) {
  return jwt.sign(
    {
      id: user.id,
      version: user.tokenVersion || 0,
    },
    SECRET,
    { expiresIn: "8h" }
  );
}

function auth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");

  if (!token) {
    return fail(res, "Please sign in to continue.", 401);
  }

  try {
    const decoded = jwt.verify(token, SECRET);
    const db = getDatabase();

    const user = db.users.find((u) => u.id === decoded.id);

    if (!user) {
      return fail(res, "Account not found.", 401);
    }

    // Reject tokens issued before the latest logout.
    if ((decoded.version || 0) !== (user.tokenVersion || 0)) {
      return fail(res, "Your session has expired. Please sign in again.", 401);
    }

    req.userId = user.id;
    req.currentUser = user;

    next();
  } catch (error) {
    return fail(res, "Invalid or expired session. Please sign in again.", 401);
  }
}

// ------------------------------------
// INPUT VALIDATION
// ------------------------------------

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validAmount(amount) {
  return Number.isSafeInteger(amount) && amount > 0;
}

function findPreviousRequest(db, userId, requestId) {
  if (!requestId) return null;

  return db.transactions.find(
    (tx) =>
      tx.userId === userId &&
      tx.requestId === requestId
  );
}

function getRequestId(req) {
  const value =
    req.headers["idempotency-key"] ||
    req.body?.requestId;

  if (!value) return null;

  if (
    typeof value !== "string" ||
    value.length < 8 ||
    value.length > 100
  ) {
    return false;
  }

  return value;
}

// ------------------------------------
// INITIAL DEMO DATA
// ------------------------------------

async function seed() {
  const db = getDatabase();

  for (const user of db.users) {
    if (!Number.isFinite(user.tokenVersion)) {
      user.tokenVersion = 0;
    }

    if (!user.passwordHash) {
      user.passwordHash = await bcrypt.hash("Demo@123", 10);
    }

    if (!Number.isFinite(user.balance)) {
      user.balance = 0;
    }
  }

  if (db.transactions.length === 0) {
    const demoUser = db.users.find(
      (u) => u.id === "usr_harshani"
    );

    if (demoUser) {
      const now = Date.now();

      db.transactions.push(
        {
          id: id("txn"),
          type: "purchase",
          amount: 1200,
          description: "Demo CAP purchase",
          status: "completed",
          createdAt: new Date(now - 86400000 * 2).toISOString(),
          userId: demoUser.id,
          reference: "CAP-DEMO-001",
        },
        {
          id: id("txn"),
          type: "received",
          amount: 500,
          description: "Received from Alex Morgan",
          status: "completed",
          createdAt: new Date(now - 86400000).toISOString(),
          userId: demoUser.id,
          reference: "CAP-DEMO-002",
          counterparty: "Alex Morgan",
        },
        {
          id: id("txn"),
          type: "usage",
          amount: 150,
          description: "Amerigam premium feature",
          status: "completed",
          createdAt: new Date(now - 3600000 * 5).toISOString(),
          userId: demoUser.id,
          reference: "CAP-DEMO-003",
        }
      );
    }
  }

  write(db);
}

// ------------------------------------
// HEALTH CHECK
// ------------------------------------

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    ok: true,
    app: "Amerigam CAP Wallet",
    status: "running",
    timestamp: new Date().toISOString(),
  });
});

// ------------------------------------
// REGISTER
// ------------------------------------

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password } = req.body || {};

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return fail(res, "Please enter all required details.");
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2 || cleanName.length > 60) {
      return fail(res, "Name must contain 2 to 60 characters.");
    }

    if (!validEmail(cleanEmail)) {
      return fail(res, "Please enter a valid email address.");
    }

    if (password.length < 8 || password.length > 72) {
      return fail(res, "Password must contain 8 to 72 characters.");
    }

    const db = getDatabase();

    const existingUser = db.users.find(
      (u) => u.email.toLowerCase() === cleanEmail
    );

    if (existingUser) {
      return fail(res, "An account with this email already exists.", 409);
    }

    const user = {
      id: id("usr"),
      name: cleanName,
      email: cleanEmail,
      passwordHash: await bcrypt.hash(password, 12),
      balance: 0,
      tokenVersion: 0,
      createdAt: new Date().toISOString(),
    };

    db.users.push(user);
    write(db);

    res.status(201).json({
      success: true,
      message: "Account created successfully.",
      token: tokenFor(user),
      user: safeUser(user),
    });
  } catch (error) {
    console.error("Registration error:", error);
    return fail(res, "Registration failed. Please try again.", 500);
  }
});

// ------------------------------------
// LOGIN
// ------------------------------------

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return fail(res, "Email and password are required.");
    }

    const db = getDatabase();

    const user = db.users.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase()
    );

    if (
      !user ||
      !(await bcrypt.compare(password, user.passwordHash || ""))
    ) {
      return fail(res, "Email or password is incorrect.", 401);
    }

    res.json({
      success: true,
      message: "Login successful.",
      token: tokenFor(user),
      user: safeUser(user),
    });
  } catch (error) {
    console.error("Login error:", error);
    return fail(res, "Unable to login. Please try again.", 500);
  }
});

// ------------------------------------
// LOGOUT
// ------------------------------------

app.post("/api/auth/logout", auth, (req, res) => {
  try {
    const db = getDatabase();

    const user = db.users.find((u) => u.id === req.userId);

    if (!user) {
      return fail(res, "Account not found.", 404);
    }

    // Invalidate all existing tokens for this user.
    user.tokenVersion = (user.tokenVersion || 0) + 1;

    write(db);

    res.json({
      success: true,
      message: "Logged out successfully.",
    });
  } catch (error) {
    console.error("Logout error:", error);
    return fail(res, "Unable to logout.", 500);
  }
});

// ------------------------------------
// CURRENT USER PROFILE
// ------------------------------------

app.get("/api/me", auth, (req, res) => {
  const db = getDatabase();

  const user = db.users.find((u) => u.id === req.userId);

  if (!user) {
    return fail(res, "Account not found.", 404);
  }

  res.json({
    success: true,
    user: safeUser(user),
  });
});

// ------------------------------------
// ALL OTHER USERS
// ------------------------------------

app.get("/api/users", auth, (req, res) => {
  const db = getDatabase();

  const users = db.users
    .filter((u) => u.id !== req.userId)
    .map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
    }));

  res.json({ success: true, users });
});

// ------------------------------------
// TRANSACTION HISTORY
// ------------------------------------

app.get("/api/transactions", auth, (req, res) => {
  const db = getDatabase();

  let transactions = db.transactions.filter(
    (tx) => tx.userId === req.userId
  );

  const { type, search, from, to, status } = req.query;

  if (type && type !== "all") {
    transactions = transactions.filter(
      (tx) => tx.type === type
    );
  }

  if (status) {
    transactions = transactions.filter(
      (tx) => tx.status === status
    );
  }

  if (search) {
    const term = String(search).toLowerCase();

    transactions = transactions.filter((tx) =>
      `${tx.description} ${tx.reference} ${tx.counterparty || ""}`
        .toLowerCase()
        .includes(term)
    );
  }

  if (from && !Number.isNaN(Date.parse(from))) {
    transactions = transactions.filter(
      (tx) => new Date(tx.createdAt) >= new Date(from)
    );
  }

  if (to && !Number.isNaN(Date.parse(to))) {
    const endDate = new Date(to);
    endDate.setHours(23, 59, 59, 999);

    transactions = transactions.filter(
      (tx) => new Date(tx.createdAt) <= endDate
    );
  }

  transactions.sort(
    (a, b) =>
      new Date(b.createdAt) - new Date(a.createdAt)
  );

  res.json({
    success: true,
    count: transactions.length,
    transactions,
  });
});

// ------------------------------------
// ------------------------------------
// RAZORPAY CHECKOUT
// ------------------------------------
function razorpayAuthHeader() {
  return "Basic " + Buffer.from(
    `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
  ).toString("base64");
}

app.post("/api/wallet/razorpay/order", auth, async (req, res) => {
  try {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      return fail(res, "Razorpay TEST keys are not configured. Add them to server/.env.", 503);
    }
    const rupees = Number(req.body?.rupees);
    if (!Number.isSafeInteger(rupees) || rupees < 10 || rupees > 100000) {
      return fail(res, "Enter a whole INR amount between ₹10 and ₹1,00,000.");
    }
    const db = getDatabase();
    const user = db.users.find((item) => item.id === req.userId);
    if (!user) return fail(res, "Account not found.", 404);

    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { Authorization: razorpayAuthHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: rupees * 100,
        currency: "INR",
        receipt: `cap_${crypto.randomBytes(10).toString("hex")}`,
        notes: { userId: user.id, capAmount: String(rupees * 10), purpose: "AMERIGAM CAP wallet top-up" }
      })
    });
    const order = await response.json().catch(() => ({}));
    if (!response.ok || !order.id) {
      console.error("Razorpay order creation failed:", order);
      return fail(res, order.error?.description || "Unable to create Razorpay order.", 502);
    }
    if (!Array.isArray(db.pendingPayments)) db.pendingPayments = [];
    db.pendingPayments.push({
      orderId: order.id, userId: user.id, rupees, capAmount: rupees * 10,
      status: "created", createdAt: new Date().toISOString()
    });
    write(db);
    res.json({
      success: true, keyId: process.env.RAZORPAY_KEY_ID,
      orderId: order.id, amount: order.amount, currency: order.currency,
      name: "AMERIGAM", description: `Add ${(rupees * 10).toLocaleString("en-IN")} CAP to your wallet`
    });
  } catch (error) {
    console.error("Razorpay order error:", error);
    fail(res, "Could not start payment. Please try again.", 500);
  }
});

app.post("/api/wallet/razorpay/verify", auth, async (req, res) => {
  try {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      return fail(res, "Razorpay is not configured.", 503);
    }
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
    if (![orderId, paymentId, signature].every((v) => typeof v === "string" && v.length)) {
      return fail(res, "Payment verification details are incomplete.");
    }
    const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`).digest("hex");
    const a = Buffer.from(signature), b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return fail(res, "Payment signature could not be verified.");
    }

    const db = getDatabase();
    if (!Array.isArray(db.pendingPayments)) db.pendingPayments = [];
    if (!Array.isArray(db.transactions)) db.transactions = [];
    const pending = db.pendingPayments.find((p) => p.orderId === orderId && p.userId === req.userId);
    if (!pending) return fail(res, "Payment order not found for this account.", 404);
    if (pending.status === "paid" || db.transactions.some((tx) => tx.paymentId === paymentId || tx.orderId === orderId)) {
      return res.json({ success: true, alreadyProcessed: true, message: "Payment already credited." });
    }
    if (pending.status !== "created") return fail(res, "This payment order is no longer payable.");

    // Verify capture and amount directly with Razorpay before crediting CAP.
    const check = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: razorpayAuthHeader() }
    });
    const payment = await check.json().catch(() => ({}));
    if (!check.ok || payment.order_id !== orderId || payment.status !== "captured" ||
        payment.amount !== pending.rupees * 100 || payment.currency !== "INR") {
      return fail(res, "Payment is not captured or does not match this order. CAP has not been added.");
    }
    const user = db.users.find((u) => u.id === req.userId);
    if (!user) return fail(res, "Account not found.", 404);
    user.balance = Number(user.balance || 0) + pending.capAmount;
    const tx = {
      id: `tx_${crypto.randomBytes(8).toString("hex")}`,
      userId: user.id, type: "purchase", amount: pending.capAmount,
      description: "CAP purchased through Razorpay", reference: paymentId,
      paymentId, orderId, paymentMethod: "razorpay", createdAt: new Date().toISOString()
    };
    db.transactions.push(tx);
    pending.status = "paid";
    pending.paymentId = paymentId;
    pending.paidAt = new Date().toISOString();
    write(db);
    res.json({ success: true, balance: user.balance, transaction: tx, message: `${pending.capAmount.toLocaleString("en-IN")} CAP added.` });
  } catch (error) {
    console.error("Razorpay verification error:", error);
    fail(res, "Payment verification failed. If money was deducted, contact support.", 500);
  }
});

// BUY CAP - DEMO ONLY
// ------------------------------------

app.post("/api/wallet/purchase-demo", auth, (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return fail(res, "Demo purchases are disabled in production. Use secure checkout.", 404);
  }

  try {
    const rupees = Number(req.body?.rupees);

    if (
      !Number.isSafeInteger(rupees) ||
      rupees < 10 ||
      rupees > 100000
    ) {
      return fail(
        res,
        "Enter a whole INR amount between ₹10 and ₹1,00,000."
      );
    }

    const requestId = getRequestId(req);

    if (requestId === false) {
      return fail(res, "Invalid transaction request ID.");
    }

    const db = getDatabase();
    const user = db.users.find((u) => u.id === req.userId);

    if (!user) {
      return fail(res, "Account not found.", 404);
    }

    const previous = findPreviousRequest(
      db,
      user.id,
      requestId
    );

    if (previous) {
      return res.json({
        success: true,
        message: "This purchase was already processed.",
        user: safeUser(user),
        transaction: previous,
        duplicate: true,
        demo: true,
      });
    }

    const cap = rupees * 10;

    if (!Number.isSafeInteger(cap) || !Number.isSafeInteger(user.balance + cap)) {
      return fail(res, "Purchase amount exceeds the allowed balance.");
    }

    user.balance += cap;

    const tx = {
      id: id("txn"),
      type: "purchase",
      amount: cap,
      rupees,
      description: "Demo CAP purchase",
      status: "completed",
      createdAt: new Date().toISOString(),
      userId: user.id,
      reference: reference("CAP"),
      requestId: requestId || undefined,
      paymentMode: "DEMO",
    };

    db.transactions.push(tx);
    write(db);

    res.json({
      success: true,
      message: "CAP credited successfully.",
      user: safeUser(user),
      transaction: tx,
      demo: true,
    });
  } catch (error) {
    console.error("Purchase error:", error);
    return fail(res, "Purchase could not be completed.", 500);
  }
});

// ------------------------------------
// SEND CAP
// ------------------------------------

app.post("/api/wallet/send", auth, (req, res) => {
  try {
    const { recipientId } = req.body || {};
    const amount = Number(req.body?.amount);

    if (!validAmount(amount)) {
      return fail(res, "Enter a valid whole CAP amount.");
    }

    if (!recipientId || typeof recipientId !== "string") {
      return fail(res, "Please select a recipient.");
    }

    const requestId = getRequestId(req);

    if (requestId === false) {
      return fail(res, "Invalid transaction request ID.");
    }

    const db = getDatabase();

    const sender = db.users.find((u) => u.id === req.userId);

    const receiver = db.users.find(
      (u) => u.id === recipientId
    );

    if (!sender) {
      return fail(res, "Sender account not found.", 404);
    }

    if (!receiver || receiver.id === sender.id) {
      return fail(res, "Choose a valid Amerigam user.");
    }

    const previous = findPreviousRequest(
      db,
      sender.id,
      requestId
    );

    if (previous) {
      return res.json({
        success: true,
        message: "This transfer was already processed.",
        user: safeUser(sender),
        transaction: previous,
        duplicate: true,
        fee: 0,
      });
    }

    if (sender.balance < amount) {
      return fail(res, "Insufficient CAP balance.");
    }

    if (!Number.isSafeInteger(receiver.balance + amount)) {
      return fail(res, "Recipient balance limit exceeded.");
    }

    const ref = reference("CAP");
    const createdAt = new Date().toISOString();

    const sent = {
      id: id("txn"),
      type: "sent",
      amount,
      description: `Sent to ${receiver.name}`,
      status: "completed",
      createdAt,
      userId: sender.id,
      counterparty: receiver.name,
      reference: ref,
      requestId: requestId || undefined,
      fee: 0,
    };

    const received = {
      id: id("txn"),
      type: "received",
      amount,
      description: `Received from ${sender.name}`,
      status: "completed",
      createdAt,
      userId: receiver.id,
      counterparty: sender.name,
      reference: ref,
      fee: 0,
    };

    sender.balance -= amount;
    receiver.balance += amount;

    db.transactions.push(sent, received);

    // Persist both balances and both transaction records together.
    write(db);

    res.json({
      success: true,
      message: "CAP sent successfully.",
      user: safeUser(sender),
      transaction: sent,
      fee: 0,
    });
  } catch (error) {
    console.error("Send CAP error:", error);
    return fail(res, "Transfer could not be completed.", 500);
  }
});

// ------------------------------------
// USE CAP
// ------------------------------------

app.post("/api/wallet/use", auth, (req, res) => {
  try {
    const amount = Number(req.body?.amount);

    const label = String(
      req.body?.label || "Amerigam service"
    ).trim().slice(0, 60);

    if (!validAmount(amount)) {
      return fail(res, "Enter a valid whole CAP amount.");
    }

    const requestId = getRequestId(req);

    if (requestId === false) {
      return fail(res, "Invalid transaction request ID.");
    }

    const db = getDatabase();

    const user = db.users.find((u) => u.id === req.userId);

    if (!user) {
      return fail(res, "Account not found.", 404);
    }

    const previous = findPreviousRequest(
      db,
      user.id,
      requestId
    );

    if (previous) {
      return res.json({
        success: true,
        message: "This usage request was already processed.",
        user: safeUser(user),
        transaction: previous,
        duplicate: true,
      });
    }

    if (user.balance < amount) {
      return fail(res, "Insufficient CAP balance.");
    }

    user.balance -= amount;

    const tx = {
      id: id("txn"),
      type: "usage",
      amount,
      description: label || "Amerigam service",
      status: "completed",
      createdAt: new Date().toISOString(),
      userId: user.id,
      reference: reference("USE"),
      requestId: requestId || undefined,
    };

    db.transactions.push(tx);
    write(db);

    res.json({
      success: true,
      message: "CAP used successfully.",
      user: safeUser(user),
      transaction: tx,
    });
  } catch (error) {
    console.error("CAP usage error:", error);
    return fail(res, "CAP usage could not be completed.", 500);
  }
});

// ------------------------------------
// SINGLE TRANSACTION DETAILS
// ------------------------------------

app.get(
  "/api/transactions/:transactionId",
  auth,
  (req, res) => {
    const db = getDatabase();

    const tx = db.transactions.find(
      (t) =>
        t.id === req.params.transactionId &&
        t.userId === req.userId
    );

    if (!tx) {
      return fail(res, "Transaction not found.", 404);
    }

    res.json({
      success: true,
      transaction: tx,
    });
  }
);

// ------------------------------------
// ERROR HANDLER
// ------------------------------------

app.use((error, req, res, next) => {
  console.error("API error:", error.message);

  if (res.headersSent) {
    return next(error);
  }

  if (error.message === "Origin not allowed by CORS") {
    return fail(res, "Frontend origin is not allowed.", 403);
  }

  return fail(res, "Internal server error.", 500);
});

// ------------------------------------
// START SERVER
// ------------------------------------

async function startServer() {
  try {
    await seed();

    const server = app.listen(PORT, "0.0.0.0", () => {
      console.log("--------------------------------");
      console.log("AMERIGAM CAP WALLET API");
      console.log(`Server: http://localhost:${PORT}`);
      console.log("Status: Running");
      console.log("--------------------------------");
    });

    server.on("error", (error) => {
      if (error.code === "EADDRINUSE") {
        console.error(
          `Port ${PORT} is already in use. Stop the old server first.`
        );
      } else {
        console.error("Server error:", error);
      }

      process.exitCode = 1;
    });
  } catch (error) {
    console.error("Backend startup failed:", error);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { app, seed };
