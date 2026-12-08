const fs = require("fs");
const path = require("path");

// Existing database file — do not delete or reset.
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DATA_FILE = path.join(DATA_DIR, "data.json");
const TEMP_FILE = path.join(DATA_DIR, "data.tmp.json");

function defaultDatabase() {
  return {
    users: [],
    transactions: [],
  };
}

function validateDatabase(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Invalid database structure.");
  }

  if (!Array.isArray(data.users)) {
    data.users = [];
  }

  if (!Array.isArray(data.transactions)) {
    data.transactions = [];
  }

  data.users = data.users.map((user) => ({
    ...user,
    balance:
      Number.isSafeInteger(user.balance) && user.balance >= 0
        ? user.balance
        : 0,
    tokenVersion: Number.isSafeInteger(user.tokenVersion)
      ? user.tokenVersion
      : 0,
  }));

  return data;
}

function initializeDatabase() {
  fs.mkdirSync(DATA_DIR, { recursive: true });

  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(
      DATA_FILE,
      JSON.stringify(defaultDatabase(), null, 2),
      "utf8"
    );
  }
}

function read() {
  initializeDatabase();

  const raw = fs.readFileSync(DATA_FILE, "utf8");

  if (!raw.trim()) {
    throw new Error("Database file is empty. Restore its backup.");
  }

  let data;

  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("data.json contains invalid JSON.");
  }

  return validateDatabase(data);
}

function write(data) {
  validateDatabase(data);

  const json = JSON.stringify(data, null, 2);

  try {
    fs.writeFileSync(TEMP_FILE, json, "utf8");
    fs.renameSync(TEMP_FILE, DATA_FILE);
  } catch (error) {
    if (fs.existsSync(TEMP_FILE)) {
      try {
        fs.unlinkSync(TEMP_FILE);
      } catch {}
    }

    throw error;
  }
}

function backup() {
  initializeDatabase();

  const backupDirectory = path.join(DATA_DIR, "backups");

  if (!fs.existsSync(backupDirectory)) {
    fs.mkdirSync(backupDirectory, { recursive: true });
  }

  const backupFile = path.join(
    backupDirectory,
    `data-${Date.now()}.json`
  );

  fs.copyFileSync(DATA_FILE, backupFile);

  return backupFile;
}

initializeDatabase();

module.exports = {
  read,
  write,
  backup,
};
