import nodemailer from "nodemailer";
import { Telegraf } from "telegraf";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

let telegramBot: Telegraf | null = null;

function getTelegramBot(): Telegraf {
  if (!telegramBot && process.env.TELEGRAM_BOT_TOKEN) {
    telegramBot = new Telegraf(process.env.TELEGRAM_BOT_TOKEN);
  }
  return telegramBot!;
}

export async function sendEmailOtp(
  email: string,
  otp: string
): Promise<boolean> {
  try {
    await transporter.sendMail({
      from: process.env.EMAIL_FROM,
      to: email,
      subject: `${process.env.APP_NAME} - Verification Code`,
      html: `
        <div style="font-family: Arial, sans-serif; text-align: center; padding: 20px;">
          <h2 style="color: #0F4A4D;">${process.env.APP_NAME}</h2>
          <p>Your verification code is:</p>
          <h1 style="font-size: 32px; color: #F5A623; letter-spacing: 8px;">${otp}</h1>
          <p style="color: #666;">This code expires in ${process.env.OTP_EXPIRY_MINUTES || 5} minutes.</p>
          <p style="color: #999; font-size: 12px;">If you didn't request this, please ignore this email.</p>
        </div>
      `,
    });
    return true;
  } catch (error) {
    console.error("Email OTP send failed:", error);
    return false;
  }
}

export async function sendTelegramOtp(
  chatId: string,
  otp: string
): Promise<boolean> {
  try {
    const bot = getTelegramBot();
    if (!bot) {
      console.error("Telegram bot not configured");
      return false;
    }
    await bot.telegram.sendMessage(
      chatId,
      `🔐 *${process.env.APP_NAME}*\n\nYour verification code is:\n\`${otp}\`\n\nThis code expires in ${process.env.OTP_EXPIRY_MINUTES || 5} minutes.`,
      { parse_mode: "Markdown" }
    );
    return true;
  } catch (error) {
    console.error("Telegram OTP send failed:", error);
    return false;
  }
}
