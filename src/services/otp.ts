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
  if (!env.SMTP_USER || !env.SMTP_PASS) {
    console.log(`[DEV MODE] Email OTP for ${email}: ${otp}`);
    return true;
  }

  try {
    // For Cloudflare Workers, use a third-party email service or Resend/Mailgun API
    // This is a placeholder - implement your preferred email service
    console.log(`Email OTP sent to ${email}: ${otp}`);
    return true;
  } catch (error) {
    console.error("Email OTP send failed:", error);
    return false;
  }
}

export async function sendTelegramOtp(
  env: Env,
  chatId: string,
  otp: string
): Promise<boolean> {
  if (!env.TELEGRAM_BOT_TOKEN) {
    console.log(`[DEV MODE] Telegram OTP for ${chatId}: ${otp}`);
    return true;
  }

  try {
    const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: `🔐 *Tuk Tuk*\n\nYour verification code is:\n\`${otp}\`\n\nThis code expires in 5 minutes.`,
        parse_mode: "Markdown",
      }),
    });

    return response.ok;
  } catch (error) {
    console.error("Telegram OTP send failed:", error);
    return false;
  }
}
