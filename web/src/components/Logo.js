export default function Logo({ size = 36 }) {
  return (
    <div className="logo-wrap">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Scan2Print AI Logo"
      >
        <defs>
          <linearGradient id="s2pGrad" x1="0" y1="0" x2="64" y2="64">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#818cf8" />
          </linearGradient>
        </defs>
        {/* Outer isometric cube */}
        <polygon
          points="32,6 56,19 56,45 32,58 8,45 8,19"
          stroke="url(#s2pGrad)"
          strokeWidth="3"
          fill="rgba(56, 189, 248, 0.12)"
        />
        {/* Inner cube edges */}
        <polyline
          points="8,19 32,32 56,19"
          stroke="url(#s2pGrad)"
          strokeWidth="2.5"
          fill="none"
        />
        <line
          x1="32"
          y1="32"
          x2="32"
          y2="58"
          stroke="url(#s2pGrad)"
          strokeWidth="2.5"
        />
        {/* 3D print layer lines on top */}
        <circle cx="32" cy="19" r="3.5" fill="#38bdf8" />
      </svg>
      <span className="logo-text">
        Scan2Print <span className="logo-accent">AI</span>
      </span>
    </div>
  );
}
