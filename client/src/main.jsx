import React, {
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import { createRoot } from "react-dom/client";

import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  CircleHelp,
  CreditCard,
  Eye,
  EyeOff,
  Gift,
  History,
  Home,
  LogOut,
  Menu,
  Plus,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Wallet,
  X
} from "lucide-react";

import "./styles.css";

const API = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:5000/api" : "/api")
).replace(/\/$/, "");

const money = (value) =>
  new Intl.NumberFormat("en-IN").format(
    Number(value) || 0
  );

const date = (value) => {
  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return "Date unavailable";
  }

  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const createRequestId = () => {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `cap-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}`;
};

const getInitials = (name = "") =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

function PageTitle({ eyebrow, title, desc }) {
  return (
    <div className="page-heading inner-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p className="muted">{desc}</p>
      </div>
    </div>
  );
}

function Transactions({
  items,
  onSelect,
  icon,
  color,
  detailed = false
}) {
  if (!items.length) {
    return (
      <div className="empty">
        <div><History /></div>
        <b>No transactions found</b>
        <span>Your CAP activity will appear here.</span>
      </div>
    );
  }

  return (
    <div className="transactions">
      {items.map((transaction) => (
        <button
          className="tx-row"
          key={transaction.id}
          onClick={() => onSelect(transaction)}
        >
          <span className={`tx-icon ${color(transaction)}`}>
            {icon(transaction)}
          </span>

          <span className="tx-copy">
            <b>{transaction.description}</b>
            <small>
              {date(transaction.createdAt)}
              {detailed && transaction.reference
                ? ` · ${transaction.reference}`
                : ""}
            </small>
          </span>

          <span
            className={`tx-amount ${
              transaction.type === "sent" ||
              transaction.type === "usage"
                ? "negative"
                : "positive"
            }`}
          >
            {transaction.type === "sent" ||
            transaction.type === "usage"
              ? "−"
              : "+"}
            {money(transaction.amount)} <small>CAP</small>
          </span>

          <ArrowRight className="tx-arrow" />
        </button>
      ))}
    </div>
  );
}

function App() {
  const [token, setToken] = useState(
    () => localStorage.getItem("cap_token") || ""
  );

  const [user, setUser] = useState(null);
  const [page, setPage] = useState("home");

  const [transactions, setTransactions] = useState([]);
  const [users, setUsers] = useState([]);

  const [busy, setBusy] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(
    Boolean(token)
  );

  const [toast, setToast] = useState("");
  const [error, setError] = useState("");

  const [modal, setModal] = useState("");
  const [selected, setSelected] = useState(null);
  const [recipient, setRecipient] = useState(null);

  const [query, setQuery] = useState("");
  const [amount, setAmount] = useState("");
  const [rupees, setRupees] = useState("100");

  const [showBalance, setShowBalance] = useState(true);

  const [authMode, setAuthMode] = useState("login");

  const [authForm, setAuthForm] = useState({
    name: "",
    email: "",
    password: ""
  });

  const [filter, setFilter] = useState("all");
  const [mobileNav, setMobileNav] = useState(false);

  const [usageLabel, setUsageLabel] = useState(
    "Amerigam premium feature"
  );

  const [profileMenu, setProfileMenu] = useState(false);

  const requestIdRef = useRef("");

  const tokenRef = useRef(token);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  // API REQUEST HANDLER

  async function api(path, options = {}) {
    const headers = {
      "Content-Type": "application/json",

      ...(tokenRef.current
        ? {
            Authorization: `Bearer ${tokenRef.current}`
          }
        : {}),

      ...(options.headers || {})
    };

    let response;

    try {
      response = await fetch(`${API}${path}`, {
        ...options,
        headers
      });
    } catch {
      throw new Error(
        "Unable to connect to server. Please check backend."
      );
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.message ||
        data.error ||
        "Something went wrong."
      );
    }

    return data;
  }

  // LOAD USER, BALANCE, TRANSACTIONS

  async function refresh() {
    const [me, tx, us] = await Promise.all([
      api("/me"),
      api("/transactions"),
      api("/users")
    ]);

    if (!me.user) {
      throw new Error(
        "Session expired. Please sign in again."
      );
    }

    setUser(me.user);

    setTransactions(
      Array.isArray(tx.transactions)
        ? tx.transactions
        : []
    );

    const availableUsers = Array.isArray(us.users)
      ? us.users
      : [];

    setUsers(
      availableUsers.filter(
        (item) => item.id !== me.user.id
      )
    );
  }

  // CLEAR SESSION

  function clearSession(message = "") {
    localStorage.removeItem("cap_token");

    tokenRef.current = "";

    setToken("");
    setUser(null);
    setTransactions([]);
    setUsers([]);

    setPage("home");
    setModal("");
    setSelected(null);
    setRecipient(null);

    setProfileMenu(false);
    setSessionLoading(false);

    setAmount("");
    setQuery("");
    setError("");

    requestIdRef.current = "";

    if (message) {
      setToast(message);
    }
  }

  // RESTORE LOGIN SESSION

  useEffect(() => {
    let active = true;

    async function loadSession() {
      if (!token) {
        setSessionLoading(false);
        return;
      }

      setSessionLoading(true);

      try {
        await refresh();
      } catch (err) {
        if (active) {
          clearSession(
            err.message ||
            "Session expired. Please sign in again."
          );
        }
      } finally {
        if (active) {
          setSessionLoading(false);
        }
      }
    }

    loadSession();

    return () => {
      active = false;
    };
  }, [token]);

  // TOAST AUTO HIDE

  useEffect(() => {
    if (!toast) return;

    const timer = setTimeout(() => {
      setToast("");
    }, 3000);

    return () => clearTimeout(timer);
  }, [toast]);

  // REGISTER / LOGIN

  async function submitAuth(event) {
    event.preventDefault();

    if (busy) return;

    setBusy(true);
    setError("");

    try {
      const payload = {
        email: authForm.email.trim().toLowerCase(),
        password: authForm.password
      };

      if (authMode === "register") {
        payload.name = authForm.name.trim();

        if (!payload.name) {
          throw new Error("Please enter your full name.");
        }
      }

      const data = await api(`/auth/${authMode}`, {
        method: "POST",
        body: JSON.stringify(payload)
      });

      if (!data.token) {
        throw new Error(
          "Server did not return authentication token."
        );
      }

      localStorage.setItem("cap_token", data.token);

      tokenRef.current = data.token;

      setToken(data.token);

      setUser(data.user || null);

      setPage("home");

      setAuthForm({
        name: "",
        email: "",
        password: ""
      });

      setToast(
        authMode === "register"
          ? "Account created successfully!"
          : "Welcome back to Amerigam!"
      );

    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // LOGOUT

  async function logout() {
    if (busy) return;

    setBusy(true);

    try {
      await api("/auth/logout", {
        method: "POST"
      });
    } catch {
      // Clear local session even if backend is unavailable.
    } finally {
      clearSession("Logged out successfully.");
      setBusy(false);
    }
  }

  // OPEN TRANSACTION MODAL

  function openActionModal(type) {
    requestIdRef.current = createRequestId();

    setError("");
    setModal(type);
  }

// RAZORPAY CHECKOUT FLOW
  async function startRazorpayPurchase() {
    if (busy || !validRupees) return;
    setBusy(true);
    setError("");
    try {
      const order = await api("/wallet/razorpay/order", {
        method: "POST",
        body: JSON.stringify({ rupees: Number(rupees) })
      });

      if (!window.Razorpay) {
        await new Promise((resolve, reject) => {
          const existing = document.querySelector('script[data-razorpay-checkout]');
          if (existing) {
            existing.addEventListener("load", resolve, { once: true });
            existing.addEventListener("error", reject, { once: true });
            return;
          }
          const script = document.createElement("script");
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.async = true;
          script.dataset.razorpayCheckout = "true";
          script.onload = resolve;
          script.onerror = () => reject(new Error("Unable to load Razorpay Checkout. Check your internet connection."));
          document.body.appendChild(script);
        });
      }
      if (!window.Razorpay) throw new Error("Razorpay Checkout could not be initialized.");

      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency || "INR",
        name: order.name || "AMERIGAM",
        description: order.description || "CAP wallet top-up",
        order_id: order.orderId,
        theme: { color: "#635bff" },
        handler: async (paymentResult) => {
          setBusy(true);
          setError("");
          try {
            await api("/wallet/razorpay/verify", {
              method: "POST",
              body: JSON.stringify(paymentResult)
            });
            await refresh();
            setModal("");
            setRupees("100");
            setToast(`${money(capPreview)} CAP added to your wallet!`);
          } catch (verifyError) {
            setError(`${verifyError.message} If payment was deducted, contact support with your Razorpay payment ID.`);
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => setBusy(false)
        }
      });
      checkout.on("payment.failed", (event) => {
        setError(event.error?.description || "Payment failed. No CAP was added.");
        setBusy(false);
      });
      setBusy(false);
      checkout.open();
    } catch (checkoutError) {
      setError(checkoutError.message || "Unable to start payment.");
      setBusy(false);
    }
  }

    // TRANSACTION ACTION

  async function action(path, body, successMessage) {
    if (busy) return;

    if (!requestIdRef.current) {
      requestIdRef.current = createRequestId();
    }

    setBusy(true);
    setError("");

    const requestId = requestIdRef.current;

    try {
      await api(path, {
        method: "POST",

        headers: {
          "Idempotency-Key": requestId
        },

        body: JSON.stringify({
          ...body,
          requestId
        })
      });

      await refresh();

      requestIdRef.current = "";

      setModal("");
      setAmount("");
      setRecipient(null);

      setToast(successMessage);

    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // COPY TEXT

  async function copyText(value, successMessage) {
    try {
      await navigator.clipboard.writeText(
        String(value)
      );

      setToast(successMessage);
    } catch {
      setToast(
        "Unable to copy. Please copy manually."
      );
    }
  }

  // FILTER TRANSACTIONS

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();

    return transactions.filter((transaction) => {
      const matchesType =
        filter === "all" ||
        transaction.type === filter;

      const searchableText = `
        ${transaction.description || ""}
        ${transaction.reference || ""}
        ${transaction.counterparty || ""}
      `.toLowerCase();

      return (
        matchesType &&
        searchableText.includes(search)
      );
    });
  }, [transactions, filter, query]);

  const capPreview = Math.max(
    0,
    Math.floor(Number(rupees || 0) * 10)
  );

  const validRupees =
    Number.isSafeInteger(Number(rupees)) &&
    Number(rupees) >= 10 &&
    Number(rupees) <= 100000;

  const validAmount =
    Number.isSafeInteger(Number(amount)) &&
    Number(amount) > 0;

  const nav = [
    ["home", "Overview", Home],
    ["buy", "Buy CAP", Plus],
    ["send", "Send CAP", Send],
    ["history", "Transactions", History],
    ["usage", "Use CAP", ShoppingBag]
  ];

  const txIcon = (transaction) =>
    transaction.type === "purchase" ? (
      <Plus />
    ) : transaction.type === "received" ? (
      <ArrowDownLeft />
    ) : transaction.type === "sent" ? (
      <ArrowUpRight />
    ) : (
      <ShoppingBag />
    );

  const txColor = (transaction) =>
    transaction.type === "purchase" ||
    transaction.type === "received"
      ? "green"
      : "orange";

  function openDetail(transaction) {
    setSelected(transaction);
    setError("");
    setModal("detail");
  }

  // PART 2 STARTS FROM HERE
    if (sessionLoading) {
    return (
      <div className="auth-shell">
        <div className="auth-panel">
          <div className="auth-form">
            <div className="brand">
              <span className="brand-mark">a</span> amerigam
            </div>

            <span className="eyebrow">CAP WALLET</span>
            <h2>Preparing your wallet...</h2>

            <p className="muted">
              Securely checking your account.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="auth-shell">
        <div className="auth-art">
          <div className="brand">
            <span className="brand-mark">a</span> amerigam
          </div>

          <div className="art-copy">
            <span className="eyebrow">YOUR DIGITAL VALUE</span>

            <h1>
              One wallet.
              <br />
              <em>Infinite possibilities.</em>
            </h1>

            <p>
              Keep your CAP close. Power your Amerigam experience.
            </p>

            <div className="art-orbit">
              <div className="orbit-card">
                <span>CAP WALLET</span>

                <strong>
                  2,450 <small>CAP</small>
                </strong>

                <div className="orbit-dots">
                  •••• &nbsp; •••• &nbsp; •••• &nbsp; 2480
                </div>
              </div>

              <div className="float-chip">
                ✦ &nbsp; Secure & simple
              </div>
            </div>
          </div>

          <div className="auth-foot">
            © 2026 Amerigam · CAP Currency
          </div>
        </div>

        <div className="auth-panel">
          <form className="auth-form" onSubmit={submitAuth}>
            <div className="mobile-brand brand">
              <span className="brand-mark">a</span> amerigam
            </div>

            <span className="eyebrow">CAP WALLET</span>

            <h2>
              {authMode === "login"
                ? "Welcome back"
                : "Create your wallet"}
            </h2>

            <p className="muted">
              {authMode === "login"
                ? "Sign in to continue to your Amerigam wallet."
                : "Join Amerigam and start using CAP."}
            </p>

            {authMode === "register" && (
              <label>
                Full name

                <input
                  required
                  minLength="2"
                  value={authForm.name}
                  onChange={(event) =>
                    setAuthForm({
                      ...authForm,
                      name: event.target.value
                    })
                  }
                  placeholder="Your name"
                />
              </label>
            )}

            <label>
              Email address

              <input
                type="email"
                required
                autoComplete="email"
                value={authForm.email}
                onChange={(event) =>
                  setAuthForm({
                    ...authForm,
                    email: event.target.value
                  })
                }
                placeholder="Enter your email"
              />
            </label>

            <label>
              Password

              <input
                type="password"
                required
                minLength="8"
                autoComplete={
                  authMode === "login"
                    ? "current-password"
                    : "new-password"
                }
                value={authForm.password}
                onChange={(event) =>
                  setAuthForm({
                    ...authForm,
                    password: event.target.value
                  })
                }
                placeholder="Enter your password"
              />
            </label>

            {error && <div className="error">{error}</div>}

            <button
              className="primary wide"
              disabled={busy}
            >
              {busy
                ? "Please wait..."
                : authMode === "login"
                  ? "Sign in"
                  : "Create account"}

              <ArrowRight size={17} />
            </button>

            <p className="switch-auth">
              {authMode === "login"
                ? "New to Amerigam?"
                : "Already have an account?"}

              <button
                type="button"
                onClick={() => {
                  setAuthMode(
                    authMode === "login"
                      ? "register"
                      : "login"
                  );

                  setError("");
                }}
              >
                {authMode === "login"
                  ? "Create account"
                  : "Sign in"}
              </button>
            </p>

            <div className="demo-hint">
              <ShieldCheck size={16} />
              Your account is protected by secure authentication.
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <div className="brand">
          <span className="brand-mark">a</span> amerigam
        </div>

        <div className="side-label">WORKSPACE</div>

        <nav>
          {nav.map(([key, label, Icon]) => (
            <button
              key={key}
              className={page === key ? "active" : ""}
              onClick={() => {
                setPage(key);
                setMobileNav(false);
                setError("");
              }}
            >
              <Icon size={19} />

              {label}

              {key === "buy" && (
                <span className="nav-plus">+</span>
              )}
            </button>
          ))}
        </nav>

        <div className="side-bottom">
          <div className="help-card">
            <div className="help-icon">
              <CircleHelp size={18} />
            </div>

            <b>Need a hand?</b>
            <span>We're here to help you.</span>

            <button
              onClick={() =>
                setToast("Help centre will be available soon.")
              }
            >
              Visit help centre <ArrowRight size={13} />
            </button>
          </div>

          <button
            className="profile-mini"
            onClick={() => {
              setProfileMenu(false);
              setModal("logout");
              setError("");
            }}
            disabled={busy}
          >
            <div className="avatar">
              {getInitials(user.name)}
            </div>

            <div>
              <b>{user.name}</b>
              <span>CAP member</span>
            </div>

            <LogOut size={17} />
          </button>
        </div>
      </aside>

      {mobileNav && (
        <div
          className="scrim"
          onClick={() => setMobileNav(false)}
        />
      )}

      <main className="main-area">
        <header className="topbar">
          <button
            className="mobile-menu icon-btn"
            onClick={() => setMobileNav(!mobileNav)}
          >
            <Menu />
          </button>

          <div>
            <span className="breadcrumb">Wallet</span>
            <span className="crumb-sep">/</span>

            <b>
              {nav.find((item) => item[0] === page)?.[1] ||
                "Overview"}
            </b>
          </div>

          <div className="top-actions">
            <span className="secure-pill">
              <ShieldCheck size={14} />
              Secure wallet
            </span>

            <button
              className="icon-btn notification"
              onClick={() => setToast("You're all caught up.")}
            >
              <Bell size={19} />
              <i />
            </button>

            <div className="profile-menu-wrap">
              <button
                type="button"
                className={`avatar small profile-trigger ${
                  profileMenu ? "profile-active" : ""
                }`}
                onClick={() =>
                  setProfileMenu((open) => !open)
                }
                aria-label="Open profile menu"
                aria-expanded={profileMenu}
                aria-haspopup="true"
              >
                {getInitials(user.name)}
              </button>

              {profileMenu && (
                <>
                  <button
                    type="button"
                    className="profile-menu-overlay"
                    aria-label="Close profile menu"
                    onClick={() => setProfileMenu(false)}
                  />

                  <div className="profile-dropdown">
                    <div className="profile-dropdown-user">
                      <div className="avatar">
                        {getInitials(user.name)}
                      </div>

                      <div className="profile-dropdown-details">
                        <b>{user.name}</b>
                        <span>{user.email}</span>
                        <small>CAP Wallet Member</small>
                      </div>
                    </div>

                    <div className="profile-dropdown-divider" />

                    <button
                      type="button"
                      className="profile-logout"
                      disabled={busy}
                      onClick={() => {
                        setProfileMenu(false);
                        setModal("logout");
                        setError("");
                      }}
                    >
                      <LogOut size={17} />
                      <span>Logout</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <div className="content">
          {page === "home" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">
                    YOUR WALLET OVERVIEW
                  </span>

                  <h1>
                    Good to see you,{" "}
                    {user.name.split(" ")[0]} <span>✦</span>
                  </h1>

                  <p className="muted">
                    Here's what's happening with your CAP wallet.
                  </p>
                </div>

                <button
                  className="outline"
                  onClick={() => setPage("history")}
                >
                  <History size={16} /> View activity
                </button>
              </div>

              <section className="hero-grid">
                <div className="balance-card">
                  <div className="balance-top">
                    <span>
                      <span className="live-dot" />
                      YOUR CAP BALANCE
                    </span>

                    <button
                      onClick={() =>
                        setShowBalance(!showBalance)
                      }
                      aria-label={
                        showBalance
                          ? "Hide balance"
                          : "Show balance"
                      }
                    >
                      {showBalance ? <Eye size={17} /> : <EyeOff size={17} />}
                    </button>
                  </div>

                  <div className="balance-number">
                    {showBalance
                      ? money(user.balance)
                      : "••••••"}

                    <small>CAP</small>
                  </div>

                  <div className="balance-inr">
                    ≈ ₹
                    {showBalance
                      ? money(Number(user.balance || 0) / 10)
                      : "••••"}

                    <span>· In-platform value only</span>
                  </div>

                  <div className="balance-bottom">
                    <span>
                      AMERIGAM WALLET{" "}
                      <b>
                        ••••{" "}
                        {String(user.id || "")
                          .slice(-4)
                          .toUpperCase()}
                      </b>
                    </span>

                    <span className="card-mark">a.</span>
                  </div>

                  <div className="card-glow" />
                </div>

                <div className="quick-card">
                  <div>
                    <span className="eyebrow">QUICK ACTIONS</span>
                    <h3>Make your next move</h3>
                  </div>

                  <div className="quick-actions">
                    <button onClick={() => setPage("buy")}>
                      <span className="quick-icon blue"><Plus /></span>
                      <b>Buy CAP</b>
                      <small>Add to wallet</small>
                    </button>

                    <button onClick={() => setPage("send")}>
                      <span className="quick-icon purple"><Send /></span>
                      <b>Send CAP</b>
                      <small>Transfer free</small>
                    </button>

                    <button onClick={() => setPage("usage")}>
                      <span className="quick-icon peach">
                        <ShoppingBag />
                      </span>
                      <b>Use CAP</b>
                      <small>Explore services</small>
                    </button>

                    <button
                      onClick={() =>
                        copyText(user.id, "Member ID copied!")
                      }
                    >
                      <span className="quick-icon mint"><QrCode /></span>
                      <b>My ID</b>
                      <small>Receive CAP</small>
                    </button>
                  </div>
                </div>
              </section>

              <section className="stat-row">
                <div className="stat-card">
                  <span className="stat-icon blue"><Activity /></span>
                  <div>
                    <small>TRANSACTIONS</small>
                    <strong>{transactions.length}</strong>
                    <span>All wallet activity</span>
                  </div>
                </div>

                <div className="stat-card">
                  <span className="stat-icon green">
                    <ArrowDownLeft />
                  </span>

                  <div>
                    <small>CAP RECEIVED</small>

                    <strong>
                      {money(
                        transactions
                          .filter(
                            (item) =>
                              item.type === "received" ||
                              item.type === "purchase"
                          )
                          .reduce(
                            (total, item) =>
                              total + Number(item.amount || 0),
                            0
                          )
                      )}
                    </strong>

                    <span>Purchased + received</span>
                  </div>
                </div>

                <div className="stat-card">
                  <span className="stat-icon orange">
                    <ArrowUpRight />
                  </span>

                  <div>
                    <small>CAP SPENT</small>

                    <strong>
                      {money(
                        transactions
                          .filter(
                            (item) =>
                              item.type === "sent" ||
                              item.type === "usage"
                          )
                          .reduce(
                            (total, item) =>
                              total + Number(item.amount || 0),
                            0
                          )
                      )}
                    </strong>

                    <span>Sent + used in Amerigam</span>
                  </div>
                </div>
              </section>

              <section className="lower-grid">
                <div className="panel">
                  <div className="panel-head">
                    <div>
                      <h3>Recent activity</h3>
                      <p>Your latest wallet transactions</p>
                    </div>

                    <button
                      className="text-btn"
                      onClick={() => setPage("history")}
                    >
                      See all <ArrowRight size={14} />
                    </button>
                  </div>

                  <Transactions
                    items={transactions.slice(0, 5)}
                    onSelect={openDetail}
                    icon={txIcon}
                    color={txColor}
                  />
                </div>

                <div className="rate-card">
                  <div className="rate-top">
                    <span className="rate-icon"><Sparkles /></span>
                    <span className="eyebrow">
                      SIMPLE. TRANSPARENT.
                    </span>
                  </div>

                  <h3>
                    More value
                    <br />
                    inside Amerigam.
                  </h3>

                  <div className="rate-equation">
                    <span>₹10</span>
                    <ArrowRight />
                    <b>100 CAP</b>
                  </div>

                  <p>
                    Use CAP for eligible features, services and
                    shopping across the Amerigam ecosystem.
                  </p>

                  <button onClick={() => setPage("buy")}>
                    Explore CAP <ArrowRight size={15} />
                  </button>

                  <div className="rate-decoration">✳</div>
                </div>
              </section>
            </>
          )}

          {page === "buy" && (
            <>
              <PageTitle
                eyebrow="ADD VALUE"
                title="Buy CAP"
                desc="Top up your wallet and enjoy more across Amerigam."
              />

              <div className="purchase-layout">
                <div className="panel form-panel">
                  <div className="panel-head">
                    <div>
                      <h3>Choose your amount</h3>
                      <p>Enter how much you'd like to add.</p>
                    </div>

                    <span className="mini-tag">10 CAP / ₹1</span>
                  </div>

                  <label className="field-label">
                    AMOUNT IN INR
                  </label>

                  <div className="amount-input">
                    <span>₹</span>

                    <input
                      type="number"
                      min="10"
                      max="100000"
                      step="1"
                      value={rupees}
                      onChange={(event) =>
                        setRupees(event.target.value)
                      }
                    />
                  </div>

                  <div className="presets">
                    {[100, 250, 500, 1000].map((value) => (
                      <button
                        className={
                          Number(rupees) === value ? "chosen" : ""
                        }
                        onClick={() => setRupees(String(value))}
                        key={value}
                      >
                        ₹{money(value)}
                      </button>
                    ))}
                  </div>

                  <div className="conversion">
                    <div>
                      <span>You'll receive</span>
                      <strong>
                        {money(capPreview)} <small>CAP</small>
                      </strong>
                    </div>

                    <div className="conversion-arrow">
                      <ArrowRight />
                    </div>

                    <div>
                      <span>Wallet balance after</span>
                      <strong>
                        {money(
                          Number(user.balance || 0) + capPreview
                        )}{" "}
                        <small>CAP</small>
                      </strong>
                    </div>
                  </div>

                  <div className="notice">
                    <ShieldCheck size={17} />
                    <span>
                      CAP can be used within Amerigam only. Cash
                      conversion and withdrawals are unavailable.
                    </span>
                  </div>

                  {error && <div className="error">{error}</div>}

                  <button
                    className="primary wide"
                    disabled={busy || !validRupees}
                    onClick={() => openActionModal("purchase")}
                  >
                    Continue to payment <ArrowRight size={17} />
                  </button>

                  <p className="demo-disclaimer">
                    Demo checkout only · No real money will be collected
                  </p>
                </div>

                <div className="side-info">
                  <div className="info-illustration">
                    <Wallet size={46} />
                    <Sparkles className="sparkle s1" />
                    <Sparkles className="sparkle s2" />
                  </div>

                  <h3>Instant CAP credit</h3>

                  <p>
                    In this demo, a successful simulated purchase
                    credits CAP to your wallet immediately.
                  </p>

                  <div className="info-line"><Check /> Fixed conversion rate</div>
                  <div className="info-line"><Check /> No hidden transfer fees</div>
                  <div className="info-line"><Check /> Wallet activity tracking</div>
                </div>
              </div>
            </>
          )}

          {page === "send" && (
            <>
              <PageTitle
                eyebrow="MOVE CAP"
                title="Send CAP"
                desc="Send CAP to another Amerigam member. Transfers are always free."
              />

              <div className="send-layout">
                <div className="panel form-panel">
                  <h3>Who are you sending to?</h3>

                  <div className="search-box">
                    <Search />

                    <input
                      placeholder="Search by name, email or member ID"
                      value={query}
                      onChange={(event) =>
                        setQuery(event.target.value)
                      }
                    />
                  </div>

                  <div className="people-list">
                    {users
                      .filter((item) =>
                        `${item.name} ${item.email} ${item.id}`
                          .toLowerCase()
                          .includes(query.toLowerCase())
                      )
                      .map((item) => (
                        <button
                          className={`person ${
                            recipient?.id === item.id ? "selected" : ""
                          }`}
                          key={item.id}
                          onClick={() => {
                            setRecipient(item);
                            setAmount("");
                            setError("");
                          }}
                        >
                          <div className="avatar">
                            {getInitials(item.name)}
                          </div>

                          <div>
                            <b>{item.name}</b>
                            <span>{item.email}</span>
                            <small className="person-member-id">{item.id}</small>
                          </div>

                          {recipient?.id === item.id ? (
                            <Check className="person-check" />
                          ) : (
                            <ArrowRight className="person-arrow" />
                          )}
                        </button>
                      ))}

                    {users.length === 0 && (
                      <div className="empty">
                        <div><Search /></div>
                        <b>No other members found</b>
                        <span>
                          You are the only registered member on this wallet. Create a second account to test CAP transfers.
                        </span>
                      </div>
                    )}

                    {users.length > 0 &&
                      users.filter((item) =>
                        `${item.name} ${item.email} ${item.id}`
                          .toLowerCase()
                          .includes(query.toLowerCase())
                      ).length === 0 && (
                        <div className="empty">
                          <div><Search /></div>
                          <b>No matching members</b>
                          <span>Try another name or email.</span>
                        </div>
                      )}
                  </div>

                  {recipient && (
                    <>
                      <div className="field-label">
                        AMOUNT TO SEND
                      </div>

                      <div className="amount-input cap-input">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          placeholder="0"
                          value={amount}
                          onChange={(event) =>
                            setAmount(event.target.value)
                          }
                        />

                        <span>CAP</span>
                      </div>

                      <div className="transfer-summary">
                        <span>Transfer fee</span>
                        <b>0 CAP</b>
                        <span>Recipient receives</span>
                        <b>{money(Number(amount) || 0)} CAP</b>
                      </div>

                      <div className="notice">
                        <ShieldCheck size={17} />
                        Transfers cannot be withdrawn or converted to INR.
                      </div>

                      {Number(amount) > Number(user.balance) && (
                        <div className="error">
                          Insufficient CAP balance.
                        </div>
                      )}

                      {error && <div className="error">{error}</div>}

                      <button
                        className="primary wide"
                        disabled={
                          busy ||
                          !validAmount ||
                          Number(amount) > Number(user.balance)
                        }
                        onClick={() => openActionModal("send")}
                      >
                        Review transfer <ArrowRight size={17} />
                      </button>
                    </>
                  )}
                </div>

                <div className="side-info send-info">
                  <div className="receive-bubble">
                    <QrCode size={42} />
                  </div>

                  <h3>Receive CAP too</h3>

                  <p>
                    Share your Amerigam member ID with someone to
                    receive CAP.
                  </p>

                  <div className="member-id">
                    <span>YOUR MEMBER ID</span>
                    <b>{user.id}</b>

                    <button
                      onClick={() =>
                        copyText(user.id, "Member ID copied!")
                      }
                    >
                      Copy ID
                    </button>
                  </div>

                  <div className="fee-note">
                    <Check /> Zero transfer fee. Always.
                  </div>
                </div>
              </div>
            </>
          )}

          {page === "history" && (
            <>
              <PageTitle
                eyebrow="WALLET ACTIVITY"
                title="Transactions"
                desc="Keep track of every CAP movement in your wallet."
              />

              <div className="panel history-panel">
                <div className="panel-head history-head">
                  <div>
                    <h3>All transactions</h3>
                    <p>
                      {transactions.length} total wallet activities
                    </p>
                  </div>

                  <button
                    className="outline"
                    onClick={async () => {
                      setBusy(true);

                      try {
                        await refresh();
                        setToast("Transactions refreshed.");
                      } catch (err) {
                        setError(err.message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    disabled={busy}
                  >
                    <Activity size={16} />
                    Refresh
                  </button>
                </div>

                {error && <div className="error">{error}</div>}

                <div className="history-tools">
                  <div className="search-box">
                    <Search />

                    <input
                      placeholder="Search transactions..."
                      value={query}
                      onChange={(event) =>
                        setQuery(event.target.value)
                      }
                    />

                    {query && (
                      <button
                        className="clear-search"
                        onClick={() => setQuery("")}
                        aria-label="Clear search"
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>

                  <div className="filter-tabs">
                    {[
                      ["all", "All"],
                      ["purchase", "Purchased"],
                      ["received", "Received"],
                      ["sent", "Sent"],
                      ["usage", "Used"]
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        className={
                          filter === value ? "selected" : ""
                        }
                        onClick={() => setFilter(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <Transactions
                  items={filtered}
                  onSelect={openDetail}
                  icon={txIcon}
                  color={txColor}
                  detailed
                />

                <div className="history-footer">
                  Showing {filtered.length} of {transactions.length}{" "}
                  transactions
                </div>
              </div>
            </>
          )}

          {page === "usage" && (
            <>
              <PageTitle
                eyebrow="EXPLORE AMERIGAM"
                title="Use your CAP"
                desc="Discover experiences and services where CAP can be used."
              />

              <div className="usage-banner">
                <div className="usage-banner-copy">
                  <span className="eyebrow">
                    YOUR CAP. YOUR WORLD.
                  </span>

                  <h2>
                    Make every
                    <br />
                    CAP count.
                  </h2>

                  <p>
                    Use your wallet balance to explore eligible
                    Amerigam experiences.
                  </p>

                  <div className="usage-balance">
                    <span>Available balance</span>
                    <b>
                      {money(user.balance)} <small>CAP</small>
                    </b>
                  </div>
                </div>

                <div className="usage-banner-art">
                  <div className="usage-orbit orbit-one" />
                  <div className="usage-orbit orbit-two" />

                  <div className="usage-coin">
                    <span>a.</span>
                    <small>CAP</small>
                  </div>

                  <Sparkles className="usage-sparkle sparkle-one" />
                  <Sparkles className="usage-sparkle sparkle-two" />
                </div>
              </div>

              <div className="section-heading usage-section-heading">
                <div>
                  <span className="eyebrow">MADE FOR MEMBERS</span>
                  <h3>Explore services</h3>
                  <p>Choose an experience and redeem CAP from your wallet.</p>
                </div>
                <span className="usage-section-count">04 EXPERIENCES</span>
              </div>

              <div className="service-grid">
                {[
                  {
                    id: "premium",
                    title: "Premium Membership",
                    category: "MEMBERSHIP",
                    description:
                      "Unlock premium features and an enhanced experience.",
                    amount: 500,
                    icon: Sparkles,
                    style: "service-purple"
                  },
                  {
                    id: "shopping",
                    title: "Shopping",
                    category: "MARKETPLACE",
                    description:
                      "Explore products and offers in the Amerigam marketplace.",
                    amount: 250,
                    icon: ShoppingBag,
                    style: "service-orange"
                  },
                  {
                    id: "rewards",
                    title: "Special Rewards",
                    category: "REWARDS",
                    description:
                      "Redeem CAP for eligible rewards and benefits.",
                    amount: 100,
                    icon: Gift,
                    style: "service-green"
                  },
                  {
                    id: "experiences",
                    title: "Member Experiences",
                    category: "EXPERIENCES",
                    description:
                      "Explore experiences available to Amerigam members.",
                    amount: 150,
                    icon: Activity,
                    style: "service-blue"
                  }
                ].map((service) => {
                  const Icon = service.icon;

                  return (
                    <div
                      className="service-card"
                      key={service.id}
                    >
                      <div className="service-card-topline">
                        <div className={`service-icon ${service.style}`}>
                          <Icon size={23} />
                        </div>
                        <span className="service-available">
                          <span /> Available
                        </span>
                      </div>

                      <span className="eyebrow service-category">
                        {service.category}
                      </span>

                      <h3>{service.title}</h3>
                      <p>{service.description}</p>

                      <div className="service-bottom">
                        <div>
                          <small>Starting from</small>
                          <b>
                            {money(service.amount)}{" "}
                            <small>CAP</small>
                          </b>
                        </div>

                        <button
                          className="service-action"
                          disabled={
                            Number(user.balance) < service.amount
                          }
                          onClick={() => {
                            setUsageLabel(service.title);
                            setAmount(String(service.amount));
                            setError("");
                            openActionModal("use");
                          }}
                        >
                          {Number(user.balance) < service.amount ? "Not enough CAP" : "Use CAP"} <ArrowRight size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="notice usage-notice">
                <ShieldCheck size={17} />
                <span>
                  Service usage is currently a wallet demo. CAP is an in-platform
                  currency and cannot be withdrawn or converted to cash.
                </span>
              </div>
            </>
          )}
        </div>
      </main>

      {modal && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !busy
            ) {
              setModal("");
              setError("");
            }
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-modal-title"
          >
            <button
              className="modal-close"
              onClick={() => {
                if (!busy) {
                  setModal("");
                  setError("");
                }
              }}
              disabled={busy}
              aria-label="Close modal"
            >
              <X size={19} />
            </button>

            {modal === "logout" && (
              <>
                <div className="modal-symbol blue">
                  <LogOut />
                </div>

                <span className="eyebrow">
                  ACCOUNT SECURITY
                </span>

                <h2 id="wallet-modal-title">
                  Logout from Amerigam?
                </h2>

                <p className="muted">
                  Are you sure you want to log out of your CAP
                  Wallet? You will need to sign in again to access
                  your wallet.
                </p>

                <div className="confirm-box">
                  <span>Account</span>
                  <b>{user.email}</b>

                  <span>Wallet balance</span>
                  <strong>{money(user.balance)} CAP</strong>
                </div>

                <button
                  className="primary wide"
                  disabled={busy}
                  onClick={logout}
                >
                  {busy ? "Logging out..." : "Yes, Logout"}
                  <LogOut size={17} />
                </button>

                <button
                  className="cancel-btn"
                  disabled={busy}
                  onClick={() => {
                    setModal("");
                    setError("");
                  }}
                >
                  Cancel
                </button>
              </>
            )}

            {modal === "purchase" && (
              <>
                <div className="modal-symbol green">
                  <Wallet />
                </div>

                <span className="eyebrow">WALLET TOP UP</span>

                <h2 id="wallet-modal-title">
                  Confirm your purchase
                </h2>

                <p className="muted">
                  Review your CAP purchase details before continuing.
                </p>

                <div className="confirm-box">
                  <span>Payment amount</span>
                  <strong>₹{money(rupees)}</strong>

                  <span>Conversion rate</span>
                  <b>₹1 = 10 CAP</b>

                  <span>CAP to be credited</span>
                  <strong>{money(capPreview)} CAP</strong>

                  <span>Payment method</span>
                  <b>Razorpay secure checkout</b>
                </div>

                {error && <div className="error">{error}</div>}

                <button
                  className="primary wide"
                  disabled={busy || !validRupees}
                  onClick={startRazorpayPurchase}
                >
                  {busy ? "Preparing secure checkout..." : "Pay securely with Razorpay"}
                  <ArrowRight size={17} />
                </button>

                <button
                  className="cancel-btn"
                  disabled={busy}
                  onClick={() => {
                    setModal("");
                    setError("");
                  }}
                >
                  Cancel
                </button>

                <p className="demo-disclaimer">
                  Razorpay checkout · CAP is credited only after server-side payment verification
                </p>
              </>
            )}

            {modal === "send" && (
              <>
                <div className="modal-symbol purple">
                  <Send />
                </div>

                <span className="eyebrow">CAP TRANSFER</span>

                <h2 id="wallet-modal-title">
                  Confirm your transfer
                </h2>

                <p className="muted">
                  Please verify the recipient and amount carefully.
                </p>

                <div className="transfer-person">
                  <div className="avatar">
                    {getInitials(recipient?.name)}
                  </div>

                  <div>
                    <b>{recipient?.name}</b>
                    <span>{recipient?.email}</span>
                  </div>
                </div>

                <div className="transfer-amount">
                  <span>You are sending</span>

                  <strong>
                    {money(Number(amount) || 0)} <small>CAP</small>
                  </strong>
                </div>

                <div className="confirm-box">
                  <span>Transfer fee</span>
                  <b>0 CAP</b>

                  <span>Remaining balance</span>

                  <strong>
                    {money(
                      Number(user.balance || 0) -
                      Number(amount || 0)
                    )}{" "}
                    CAP
                  </strong>
                </div>

                {error && <div className="error">{error}</div>}

                <button
                  className="primary wide"
                  disabled={
                    busy ||
                    !recipient ||
                    !validAmount ||
                    Number(amount) > Number(user.balance)
                  }
                  onClick={() =>
                    action(
                      "/wallet/send",
                      {
                        recipientId: recipient.id,
                        amount: Number(amount)
                      },
                      `${money(amount)} CAP sent successfully!`
                    )
                  }
                >
                  {busy ? "Sending..." : "Confirm & Send"}
                  <Send size={17} />
                </button>

                <button
                  className="cancel-btn"
                  disabled={busy}
                  onClick={() => {
                    setModal("");
                    setError("");
                  }}
                >
                  Go back
                </button>
              </>
            )}

            {modal === "use" && (
              <>
                <div className="modal-symbol orange">
                  <ShoppingBag />
                </div>

                <span className="eyebrow">USE YOUR CAP</span>

                <h2 id="wallet-modal-title">
                  Confirm service usage
                </h2>

                <p className="muted">
                  Review the service and CAP amount before confirming.
                </p>

                <div className="confirm-box">
                  <span>Selected service</span>
                  <b>{usageLabel}</b>

                  <span>Usage amount</span>
                  <strong>{money(amount)} CAP</strong>

                  <span>Available balance</span>
                  <b>{money(user.balance)} CAP</b>

                  <span>Balance after usage</span>
                  <strong>
                    {money(
                      Number(user.balance || 0) -
                      Number(amount || 0)
                    )}{" "}
                    CAP
                  </strong>
                </div>

                {error && <div className="error">{error}</div>}

                <button
                  className="primary wide"
                  disabled={
                    busy ||
                    !validAmount ||
                    Number(amount) > Number(user.balance)
                  }
                  onClick={() =>
                    action(
                      "/wallet/use",
                      {
                        amount: Number(amount),
                        description: usageLabel
                      },
                      `${money(amount)} CAP used successfully!`
                    )
                  }
                >
                  {busy ? "Processing..." : "Confirm usage"}
                  <ArrowRight size={17} />
                </button>

                <button
                  className="cancel-btn"
                  disabled={busy}
                  onClick={() => {
                    setModal("");
                    setError("");
                  }}
                >
                  Cancel
                </button>
              </>
            )}

            {modal === "detail" && selected && (
              <>
                <div
                  className={`modal-symbol ${
                    selected.type === "sent" ||
                    selected.type === "usage"
                      ? "orange"
                      : "green"
                  }`}
                >
                  {txIcon(selected)}
                </div>

                <span className="eyebrow">
                  TRANSACTION DETAILS
                </span>

                <h2 id="wallet-modal-title">
                  {selected.description}
                </h2>

                <div
                  className={`detail-amount ${
                    selected.type === "sent" ||
                    selected.type === "usage"
                      ? "negative"
                      : "positive"
                  }`}
                >
                  {selected.type === "sent" ||
                  selected.type === "usage"
                    ? "−"
                    : "+"}
                  {money(selected.amount)} CAP
                </div>

                <div className="confirm-box">
                  <span>Transaction type</span>

                  <b>
                    {String(selected.type || "transaction")
                      .charAt(0)
                      .toUpperCase() +
                      String(selected.type || "transaction").slice(1)}
                  </b>

                  <span>Date and time</span>
                  <b>{date(selected.createdAt)}</b>

                  <span>Status</span>

                  <strong className="status-success">
                    <Check size={14} /> Successful
                  </strong>

                  {selected.reference && (
                    <>
                      <span>Reference ID</span>
                      <b className="reference-text">
                        {selected.reference}
                      </b>
                    </>
                  )}

                  {selected.counterparty && (
                    <>
                      <span>Other member</span>
                      <b>{selected.counterparty}</b>
                    </>
                  )}
                </div>

                <button
                  className="outline wide"
                  onClick={() =>
                    copyText(
                      selected.reference || selected.id,
                      "Transaction reference copied!"
                    )
                  }
                >
                  Copy transaction reference
                </button>

                <button
                  className="cancel-btn"
                  onClick={() => {
                    setModal("");
                    setSelected(null);
                  }}
                >
                  Close
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className="toast">
          <span className="toast-check">
            <Check size={16} />
          </span>

          {toast}

          <button
            onClick={() => setToast("")}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);