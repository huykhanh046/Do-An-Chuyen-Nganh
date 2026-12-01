/**
 * HK STORE - MAIL SERVICE (Gmail OTP Dispatch via Google Apps Script)
 */
const { GOOGLE_MAIL_SCRIPT_URL } = require("../config/env");

function escapeHtml(str) {
  return String(str || "Quý khách")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildOtpHtml({ fullName, otpCode, expiresInMinutes, title, intro }) {
  const safeName = escapeHtml(fullName);
  return [
    '<div style="font-family: Arial, Helvetica, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e5e5e5; padding: 32px; background: #ffffff; color: #111111;">',
    '  <div style="border-bottom: 2px solid #111111; padding-bottom: 16px; margin-bottom: 24px;">',
    '    <h2 style="margin: 0; font-size: 22px; font-weight: 900; letter-spacing: 1.5px; text-transform: uppercase; color: #111111;">HK STORE</h2>',
    `    <p style="margin: 4px 0 0; color: #c83e2b; font-size: 12px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase;">${escapeHtml(title)}</p>`,
    "  </div>",
    `  <p style="font-size: 15px; line-height: 1.6; margin: 0 0 12px;">Xin chào <strong>${safeName}</strong>,</p>`,
    `  <p style="font-size: 15px; line-height: 1.6; margin: 0 0 20px;">${escapeHtml(intro)}</p>`,
    '  <div style="margin: 24px 0; padding: 20px; background: #f7f7f5; border: 2px dashed #111111; text-align: center; border-radius: 4px;">',
    `    <span style="font-size: 34px; font-weight: 900; letter-spacing: 10px; color: #111111; font-family: monospace;">${otpCode}</span>`,
    "  </div>",
    '  <p style="font-size: 13px; color: #555555; line-height: 1.6; margin: 0 0 24px;">',
    `    Mã xác minh có hiệu lực trong <strong>${expiresInMinutes} phút</strong>. Tuyệt đối không chia sẻ mã này cho bất kỳ ai.`,
    "  </p>",
    '  <div style="border-top: 1px solid #eeeeee; padding-top: 16px; font-size: 12px; color: #888888;">',
    "    HK Store Streetwear · 126 Thanh Vinh 10, Hoà Khánh Bắc, Đà Nẵng · Hotline: 0965 811 846",
    "  </div>",
    "</div>"
  ].join("");
}

async function sendEmail({ toEmail, toName, subject, htmlBody }) {
  const mailRes = await fetch(GOOGLE_MAIL_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      toEmail,
      toName: toName || "Quý khách",
      subject,
      htmlBody
    })
  });
  return Boolean(mailRes && mailRes.ok);
}

async function sendRegisterOtpEmail({ email, fullName, otpCode, expiresInMinutes = 5 }) {
  return sendEmail({
    toEmail: email,
    toName: fullName,
    subject: `[${otpCode}] Mã xác thực đăng ký tài khoản HK Store`,
    htmlBody: buildOtpHtml({
      fullName,
      otpCode,
      expiresInMinutes,
      title: "Xác thực đăng ký tài khoản",
      intro: "Cảm ơn bạn đã đăng ký tài khoản tại HK Store. Vui lòng nhập mã xác thực 6 chữ số dưới đây để hoàn tất:"
    })
  });
}

async function sendResetPasswordOtpEmail({ email, fullName, otpCode, expiresInMinutes = 5 }) {
  return sendEmail({
    toEmail: email,
    toName: fullName,
    subject: `[${otpCode}] Mã xác minh đặt lại mật khẩu HK Store`,
    htmlBody: buildOtpHtml({
      fullName,
      otpCode,
      expiresInMinutes,
      title: "Khôi phục mật khẩu tài khoản",
      intro: "Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản HK Store của bạn. Vui lòng nhập mã xác minh gồm 6 chữ số dưới đây:"
    })
  });
}

module.exports = {
  sendEmail,
  sendRegisterOtpEmail,
  sendResetPasswordOtpEmail
};
