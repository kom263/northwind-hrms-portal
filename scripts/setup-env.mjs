import fs from "fs";
import path from "path";
import crypto from "crypto";

const root = process.cwd();
const envPath = path.join(root, ".env");
const examplePath = path.join(root, ".env.example");

const INSECURE_PLACEHOLDERS = new Set([
  "",
  "replace-with-a-random-32-char-secret",
  "northwind-local-dev-session-secret-change-me",
  "changeme",
  "secret",
]);

function generateSecret() {
  return crypto.randomBytes(48).toString("hex");
}

function main() {
  if (!fs.existsSync(envPath)) {
    const template = fs.existsSync(examplePath)
      ? fs.readFileSync(examplePath, "utf-8")
      : 'DATABASE_URL="file:./dev.db"\nSESSION_SECRET=""\n';
    const updated = template.replace(
      /^SESSION_SECRET=.*$/m,
      `SESSION_SECRET="${generateSecret()}"`
    );
    fs.writeFileSync(envPath, updated, "utf-8");
    console.log("Created .env with a generated SESSION_SECRET.");
    return;
  }

  let content = fs.readFileSync(envPath, "utf-8");
  let modified = false;

  if (!/^DATABASE_URL=/m.test(content)) {
    content += `\nDATABASE_URL="file:./dev.db"\n`;
    modified = true;
  }

  const secretMatch = content.match(/^SESSION_SECRET=(.*)$/m);
  const currentSecret = secretMatch
    ? secretMatch[1].trim().replace(/^["']|["']$/g, "")
    : "";

  if (INSECURE_PLACEHOLDERS.has(currentSecret) || currentSecret.length < 32) {
    const freshSecret = generateSecret();
    if (secretMatch) {
      content = content.replace(
        /^SESSION_SECRET=.*$/m,
        `SESSION_SECRET="${freshSecret}"`
      );
    } else {
      content += `\nSESSION_SECRET="${freshSecret}"\n`;
    }
    modified = true;
    console.log("Updated .env with a secure randomly generated SESSION_SECRET.");
  }

  if (modified) {
    fs.writeFileSync(envPath, content, "utf-8");
  } else {
    console.log(".env already contains valid DATABASE_URL and SESSION_SECRET.");
  }
}

main();
