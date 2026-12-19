import Link from 'next/link';

export const metadata = {
  title: '私隱權政策 Privacy Policy | Somm Jr.',
  description: 'Somm Jr. 私隱權政策與用戶資料刪除說明',
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#070D1E] text-slate-100 px-4 py-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <header className="space-y-2 border-b border-[#D4AF37]/30 pb-4">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-[#F0D283]">
              Somm Jr. 私隱權政策
            </h1>
            <Link
              href="/"
              className="text-xs px-3 py-1.5 rounded-lg border border-[#D4AF37]/40 text-[#F0D283] hover:bg-[#D4AF37]/10 transition"
            >
              返回主頁
            </Link>
          </div>
          <p className="text-sm text-slate-300">Privacy Policy & Data Deletion Instructions</p>
          <p className="text-xs text-slate-400">最後更新：2026 年 12 月 20 日 / Last updated: December 20, 2026</p>
        </header>

        <section className="rounded-2xl bg-[#0D1830]/95 border border-[#1E3361] p-5 space-y-3 text-sm leading-relaxed text-slate-200">
          <h2 className="text-base font-bold text-[#F0D283]">1. 我們收集的資料 / Information We Collect</h2>
          <p>
            當你使用 Google 或 Facebook 帳號登入 Somm Jr. 時，我們只會取得用於識別帳號的基本資料（例如名稱、電郵地址、頭像及平台帳戶 ID），以及你主動填寫的稱呼、聯絡電話、餐廳工作區名稱與你上傳的酒單、發票及庫存紀錄。
          </p>
          <p className="text-slate-300 text-xs">
            When you sign in with Google or Facebook, Somm Jr. only receives basic account identifiers (such as your name, email address, profile picture, and provider account ID), along with the display name, phone number, restaurant workspace details, wine lists, invoices, and inventory records you voluntarily submit.
          </p>
        </section>

        <section className="rounded-2xl bg-[#0D1830]/95 border border-[#1E3361] p-5 space-y-3 text-sm leading-relaxed text-slate-200">
          <h2 className="text-base font-bold text-[#F0D283]">2. 資料用途 / How We Use Information</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>建立並驗證你的 Somm Jr. 帳號及餐廳工作區切換功能。</li>
            <li>儲存與顯示你的酒單庫存、發票入貨、銷量盤點及利潤報表。</li>
            <li>協助你產生供應商補貨清單草稿及改善應用程式體驗。</li>
          </ul>
          <p className="text-slate-300 text-xs">
            We do not sell, rent, or share your personal data with third parties for advertising purposes.
          </p>
        </section>

        <section className="rounded-2xl bg-[#0D1830]/95 border border-[#1E3361] p-5 space-y-3 text-sm leading-relaxed text-slate-200">
          <h2 className="text-base font-bold text-[#F0D283]">3. 資料儲存與保安 / Data Storage & Security</h2>
          <p>
            所有帳號與業務資料均透過加密連線（HTTPS）傳輸並儲存於受保護的雲端資料庫。我們僅保留提供服務所需的資料。
          </p>
          <p className="text-slate-300 text-xs">
            All account and workspace data is transmitted over encrypted HTTPS connections and stored in protected cloud infrastructure strictly as needed to operate the service.
          </p>
        </section>

        <section
          id="data-deletion"
          className="rounded-2xl bg-[#0D1830]/95 border border-[#D4AF37]/40 p-5 space-y-3 text-sm leading-relaxed text-slate-200"
        >
          <h2 className="text-base font-bold text-[#F0D283]">4. 用戶資料刪除說明 / Data Deletion Requests</h2>
          <p>
            如欲刪除你的 Somm Jr. 帳號及相關資料，請電郵至{' '}
            <a href="mailto:angus198198@gmail.com" className="text-[#F0D283] underline">
              angus150150@gmail.com
            </a>
            ，並註明你登入時使用的電郵或平台（Google / Facebook）及標題「Somm Jr. Data Deletion」。我們通常會在 7 個工作天內完成處理並回覆確認。
          </p>
          <p className="text-slate-300 text-xs">
            To request deletion of your account and associated data, email angus150150@gmail.com with the subject "Somm Jr. Data Deletion" and your sign-in provider (Google or Facebook). Requests are typically processed within 7 business days.
          </p>
        </section>

        <section className="rounded-2xl bg-[#0D1830]/95 border border-[#1E3361] p-5 space-y-2 text-sm text-slate-200">
          <h2 className="text-base font-bold text-[#F0D283]">5. 聯絡我們 / Contact Us</h2>
          <p>
            如對本政策有任何疑問，請聯絡：{' '}
            <a href="mailto:angus150150@gmail.com" className="text-[#F0D283] underline">
              angus150150@gmail.com
            </a>
          </p>
        </section>
      </div>
    </main>
  );
}