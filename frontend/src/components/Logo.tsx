// The quill mark from docs/logo.svg, inline so it scales with className.
export default function Logo({ className = "h-8 w-8" }: { className?: string }) {
    return (
        <svg aria-hidden="true" viewBox="0 0 512 512" className={`shrink-0 ${className}`}>
            <rect width="512" height="512" rx="112" fill="#1d2a4a" />
            <path d="M138 392 C166 292 246 172 398 102 C386 168 356 212 316 236 L344 240 C302 302 230 354 138 392 Z" fill="#ffffff" />
            <path d="M138 392 L338 170" stroke="#1d2a4a" strokeWidth="9" strokeLinecap="round" />
            <path d="M138 418 Q250 440 380 410" fill="none" stroke="#f4b740" strokeWidth="16" strokeLinecap="round" />
        </svg>
    )
}
