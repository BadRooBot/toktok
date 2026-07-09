import { WorkerMailer } from "worker-mailer";

interface Env {
  SMTP_HOST: string;
  SMTP_PORT: string;
  SMTP_USER: string;
  SMTP_PASS: string;
  EMAIL_FROM: string;
  TELEGRAM_BOT_TOKEN: string;
}

export async function sendEmailOtp(
  env: Env,
  email: string,
  otp: string
): Promise<boolean> {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    console.log(`[DEV MODE] Email OTP for ${email}: ${otp}`);
    return true;
  }

  try {
    const port = parseInt(env.SMTP_PORT || "587");

    const mailer = await WorkerMailer.connect({
      hostname: env.SMTP_HOST,
      port: port,
      secure: port === 465,
      credentials: {
        username: env.SMTP_USER,
        password: env.SMTP_PASS,
      },
    });

    await mailer.send({
      from: env.EMAIL_FROM || `Tuk Tuk <${env.SMTP_USER}>`,
      to: email,
      subject: "Tuk Tuk - كود التحقق",
      html: `
        <div dir="rtl" style="font-family: Arial, sans-serif; text-align: center; padding: 40px; background: #1a1a2e; color: white;">
          <h1 style="color: #F5A623; font-size: 32px;">🛴 توك توك</h1>
          <p style="font-size: 18px; color: #ccc;">كود التحقق الخاص بك هو:</p>
          <div style="background: #0F4A4D; padding: 20px; border-radius: 12px; margin: 20px auto; display: inline-block;">
            <span style="font-size: 48px; font-weight: bold; letter-spacing: 8px; color: #F5A623;">${otp}</span>
          </div>
          <p style="color: #999; font-size: 14px;">هذا الكود ينتهي خلال 5 دقائق</p>
          <p style="color: #666; font-size: 12px;">إذا لم تطلب هذا الكود، تجاهل هذه الرسالة</p>
        </div>
      `,
    });

    console.log(`Email OTP sent to ${email}`);
    return true;
  } catch (error) {
    console.error("Email send failed:", error);
    return false;
  }
}

export async function sendTelegramOtp(
  env: Env,
  phoneNumber: string,
  otp: string,
  chatId?: string
): Promise<boolean> {
  if (!env.TELEGRAM_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN.trim() === "") {
    console.log(`[DEV MODE] Telegram OTP for ${phoneNumber}: ${otp}`);
    return true;
  }

  if (!chatId) {
    console.log(`Telegram chat ID not found for ${phoneNumber}.`);
    return false;
  }

  try {
    const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: `🔐 *Tuk Tuk*\n\nكود التحقق الخاص بك هو:\n\`${otp}\`\n\nهذا الكود ينتهي خلال 5 دقائق.`,
        parse_mode: "Markdown",
      }),
    });

    if (!response.ok) {
      const errorData = await response.text();
      console.error("Telegram API error:", errorData);
      return false;
    }

    return true;
  } catch (error) {
    console.error("Telegram OTP send failed:", error);
    return false;
  }
}
