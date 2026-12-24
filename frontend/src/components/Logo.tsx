export default function Logo({ className = "h-8 w-8" }: { className?: string }) {
    return <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-md bg-primary font-serif font-bold text-primary-foreground ${className}`}>Q</span>
}
