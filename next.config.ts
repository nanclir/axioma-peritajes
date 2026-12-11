import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["firebase-admin", "exceljs", "pdf-lib", "docx", "jszip", "pdf-parse", "nodemailer"],
};

export default nextConfig;
