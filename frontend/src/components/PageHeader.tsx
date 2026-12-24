import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** Consistent enterprise page opener with optional eyebrow, title, description, and primary actions. */
export default function PageHeader({
    eyebrow,
    title,
    description,
    actions,
    actionsClassName,
}: {
    eyebrow?: string
    title: string
    description?: ReactNode
    actions?: ReactNode
    actionsClassName?: string
}) {
    return (
        <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
            <div className="min-w-0 space-y-1">
                {eyebrow && (
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-gold">{eyebrow}</p>
                )}
                <h1 className="qw-page-heading text-foreground">{title}</h1>
                {description && <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>}
            </div>
            {actions && <div className={cn("flex flex-wrap items-center gap-2", actionsClassName)}>{actions}</div>}
        </header>
    )
}
