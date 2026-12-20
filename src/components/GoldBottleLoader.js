'use client';

export default function GoldBottleLoader({ show = false, message = '處理中，請稍候…' }) {
  if (!show) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#050A14]/78 backdrop-blur-sm px-6 select-none"
    >
      <div className="flex flex-col items-center gap-3.5 rounded-2xl bg-[#0B152A]/92 border border-[#D4AF37]/40 px-7 py-6 shadow-2xl">
        <div className="relative w-24 h-24">
          <svg
            viewBox="0 0 100 100"
            className="w-full h-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="sommGoldRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#A67C28" />
                <stop offset="35%" stopColor="#F5D98B" />
                <stop offset="70%" stopColor="#D4AF37" />
                <stop offset="100%" stopColor="#F0D283" />
              </linearGradient>
              <linearGradient id="sommGoldBottleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#F7E3A8" />
                <stop offset="45%" stopColor="#D4AF37" />
                <stop offset="100%" stopColor="#A97F2B" />
              </linearGradient>
            </defs>

            {/* 外層金色圓圈底座 */}
            <circle
              cx="50"
              cy="50"
              r="45"
              fill="#070D1E"
              stroke="rgba(212, 175, 55, 0.35)"
              strokeWidth="2.5"
            />

            {/* 外圈金色高光順時針掃過 */}
            <circle
              cx="50"
              cy="50"
              r="45"
              fill="none"
              stroke="url(#sommGoldRingGrad)"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeDasharray="78 205"
            >
              <animateTransform
                attributeName="transform"
                type="rotate"
                from="0 50 50"
                to="360 50 50"
                dur="1.4s"
                repeatCount="indefinite"
              />
            </circle>

            {/* 內層幼金圈 */}
            <circle
              cx="50"
              cy="50"
              r="37"
              fill="none"
              stroke="rgba(240, 210, 131, 0.45)"
              strokeWidth="1.2"
            />

            {/* 金色酒樽（於圓圈中央順時針轉動） */}
            <g>
              <animateTransform
                attributeName="transform"
                type="rotate"
                from="0 50 50"
                to="360 50 50"
                dur="2.2s"
                repeatCount="indefinite"
              />
              {/* 樽口封帽 */}
              <rect
                x="46.5"
                y="21"
                width="7"
                height="4"
                rx="1.2"
                fill="url(#sommGoldBottleGrad)"
              />
              {/* 樽身輪廓（波爾多樽型） */}
              <path
                d="M47 25.5 H53 V34 C53 38 59.5 40 59.5 47 V74 C59.5 76.2 57.7 78 55.5 78 H44.5 C42.3 78 40.5 76.2 40.5 74 V47 C40.5 40 47 38 47 34 Z"
                fill="url(#sommGoldBottleGrad)"
                stroke="#F7E5AE"
                strokeWidth="0.9"
              />
              {/* 酒標鏤空細線 */}
              <rect
                x="43.5"
                y="51"
                width="13"
                height="13.5"
                rx="1.6"
                fill="#0A1328"
                stroke="#F0D283"
                strokeWidth="0.9"
              />
              <line
                x1="46"
                y1="55.5"
                x2="54"
                y2="55.5"
                stroke="#F0D283"
                strokeWidth="1"
                strokeLinecap="round"
              />
              <line
                x1="46"
                y1="59.5"
                x2="52"
                y2="59.5"
                stroke="#D4AF37"
                strokeWidth="0.9"
                strokeLinecap="round"
              />
            </g>
          </svg>
        </div>

        <div className="text-center space-y-0.5">
          <p className="text-xs font-semibold tracking-wider text-[#F0D283]">
            {message || '處理中，請稍候…'}
          </p>
          <p className="text-[10px] tracking-[0.22em] text-slate-400 uppercase">
            Somm Jr.
          </p>
        </div>
      </div>
    </div>
  );
}
