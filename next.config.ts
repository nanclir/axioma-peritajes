import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["firebase-admin", "exceljs", "pdf-lib", "docx"],
};

export default nextConfig;
