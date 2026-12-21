const nodemailer = require("nodemailer");

const escapeHtml = (value) => value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const sendCredentialEmail = async ({ name, usn, email, password }) => {
    const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
    const port = Number(SMTP_PORT);
    if (
        !SMTP_HOST ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535 ||
        !["true", "false"].includes(SMTP_SECURE) ||
        !SMTP_USER ||
        !SMTP_PASS ||
        !SMTP_FROM
    ) {
        const error = new Error("SMTP_NOT_CONFIGURED");
        error.code = "SMTP_NOT_CONFIGURED";
        throw error;
    }

    const transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port,
        secure: SMTP_SECURE === "true",
        auth: {
            user: SMTP_USER,
            pass: SMTP_PASS
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000
    });

    const safeName = escapeHtml(name);
    const safeUsn = escapeHtml(usn);
    const safePassword = escapeHtml(password);

    await transporter.sendMail({
        from: SMTP_FROM,
        to: email,
        subject: "Your RideEase login credentials",
        text: `Welcome to RideEase, ${name}!\n\nYour USN: ${usn}\nTemporary password: ${password}\n\nSign in to RideEase with your USN and this temporary password. You will be asked to set a new password after your first sign-in. This password expires in 24 hours. Never share it with anyone.`,
        html: `
          <div style="background:#f1f5f9;padding:32px 16px;font-family:Arial,sans-serif;color:#0f172a">
            <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:32px">
              <p style="margin:0;color:#4d7c0f;font-size:13px;font-weight:bold;letter-spacing:2px">RIDEEASE</p>
              <h1 style="margin:16px 0 8px;font-size:26px">Welcome, ${safeName}!</h1>
              <p style="color:#475569;line-height:1.6">Your account is ready. Sign in with your USN and the temporary password below. RideEase will ask you to set a new password after your first sign-in.</p>
              <p style="margin:24px 0 8px;color:#475569;font-size:14px">Student USN</p>
              <p style="margin:0;font-size:16px;font-weight:bold">${safeUsn}</p>
              <p style="margin:24px 0 8px;color:#475569;font-size:14px">Temporary password (expires in 24 hours)</p>
              <p style="margin:0;padding:14px;border-radius:8px;background:#f1f5f9;font-family:monospace;font-size:18px;word-break:break-all">${safePassword}</p>
              <p style="margin:24px 0 0;padding:14px;border-left:4px solid #f59e0b;background:#fffbeb;color:#78350f;line-height:1.5"><strong>Security reminder:</strong> Never share this password. If you did not request this account, you can ignore this email.</p>
              <p style="margin:24px 0 0;color:#64748b;font-size:12px">This is an automated RideEase message. Please do not reply.</p>
            </div>
          </div>`
    });
};

module.exports = sendCredentialEmail;
