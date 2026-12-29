import { useEffect, useRef, useState } from "react"
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { CalendarDays, FileText, Lightbulb, LogOut, Menu, Plus, Settings2, X } from "lucide-react"
import Logo from "@/components/Logo"
import { PanelSkeleton } from "@/components/Panel"
import ThemeToggle from "@/components/ThemeToggle"
import { Button } from "@/components/ui/button"
import { api, type Me } from "@/lib/api"
import { missingSetup, useIdeas, useMe, usePosts, useProfile } from "@/lib/queries"
import { cn } from "@/lib/utils"

const NAV = [
    { to: "/", label: "Posts", icon: FileText },
    { to: "/ideas", label: "Ideas", icon: Lightbulb },
    { to: "/calendar", label: "Calendar", icon: CalendarDays },
    { to: "/settings", label: "Settings", icon: Settings2 },
] as const

function initials(name: string, email: string | null): string {
    const src = (name || email || "U").trim()
    const parts = src.split(/\s+/)
    return parts.length > 1 ? (parts[0][0] + parts[1][0]).toUpperCase() : src.slice(0, 2).toUpperCase()
}

function SidebarContent({
    me,
    todoCount,
    ideaCount,
    onClose,
    onNavigate,
    onSignOut,
}: {
    me: Me
    todoCount?: number
    ideaCount?: number
    onClose?: () => void
    onNavigate?: () => void
    onSignOut: () => void
}) {
    const integrations = [
        { label: "LinkedIn", ok: me.linkedin_connected, href: "/settings#linkedin" },
        { label: "Gemini AI", ok: me.has_gemini_key, href: "/settings#gemini" },
        { label: "Slack Bot", ok: me.slack_connected, href: "/settings#slack", optional: true },
    ]
    return (
        <div className="flex h-full flex-col">
            <div className="flex h-20 items-center gap-3 px-6">
                <Logo className="h-7 w-7 shrink-0" />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                        <span className="qw-wordmark">Quillwork</span>
                    </div>
                </div>
                {onClose && (
                    <button
                        type="button"
                        aria-label="Close navigation"
                        onClick={onClose}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                        <X className="h-4 w-4" aria-hidden />
                    </button>
                )}
            </div>

            <nav className="flex-1 space-y-1.5 px-6 py-2" aria-label="Main">
                {NAV.map(({ to, label, icon: Icon }) => {
                    const count = to === "/" ? todoCount : to === "/ideas" ? ideaCount : undefined
                    return (
                        <NavLink
                            key={to}
                            to={to}
                            end={to === "/"}
                            onClick={onNavigate}
                            className={({ isActive }) =>
                                cn(
                                    "group flex items-center gap-2.5 min-h-11 rounded-md border border-transparent px-3 py-2 text-sm font-medium transition-colors",
                                    isActive
                                        ? "bg-card border-border text-foreground"
                                        : "text-muted-foreground hover:bg-accent hover:text-foreground",
                                )
                            }
                        >
                            {({ isActive }) => (
                                <>
                                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                                    <span className="flex-1">{label}</span>
                                    {count !== undefined && count > 0 && (
                                        <span
                                            className={cn(
                                                "rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                                                isActive ? "bg-accent text-accent-foreground" : "bg-muted text-foreground",
                                            )}
                                        >
                                            {count}
                                        </span>
                                    )}
                                </>
                            )}
                        </NavLink>
                    )
                })}
            </nav>

            <div className="space-y-3 border-t p-5">
                <ThemeToggle />
                <div className="rounded-md border bg-card p-2.5">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Connections</p>
                    <ul className="space-y-1.5">
                        {integrations.map((item) => (
                            <li key={item.label}>
                                <Link
                                    to={item.href}
                                    onClick={onNavigate}
                                    className="flex items-center justify-between rounded px-1.5 py-1 text-xs transition-colors hover:bg-accent"
                                >
                                    <span className="flex items-center gap-2">
                                        <span
                                            className={cn(
                                                "h-2 w-2 rounded-full",
                                                item.ok ? "bg-success" : item.optional ? "bg-muted-foreground/40" : "bg-destructive",
                                            )}
                                            aria-hidden
                                        />
                                        <span className="font-medium text-foreground">{item.label}</span>
                                    </span>
                                    <span className="text-[11px] text-muted-foreground">
                                        {item.ok ? "Active" : item.optional ? "Off" : "Setup"}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="flex items-center gap-2.5 rounded-md px-1 py-2">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                        {initials(me.name, me.email)}
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-foreground">{me.name || me.email || "Account"}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{me.timezone}</p>
                    </div>
                    <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={onSignOut} aria-label="Sign out" title="Sign out">
                        <LogOut className="h-4 w-4" aria-hidden />
                    </Button>
                </div>
            </div>
        </div>
    )
}

/** Signed-in enterprise shell: left sidebar, utility header, mobile drawer, and setup guard. */
export default function AppLayout() {
    const location = useLocation()
    const qc = useQueryClient()
    const [mobileOpen, setMobileOpen] = useState(false)
    const menuBtnRef = useRef<HTMLButtonElement>(null)
    const me = useMe()
    const profile = useProfile(!!me.data)
    const todo = usePosts("todo")
    const ideas = useIdeas()

    useEffect(() => {
        if (!mobileOpen) return
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setMobileOpen(false)
                menuBtnRef.current?.focus()
            }
        }
        const prev = document.body.style.overflow
        document.body.style.overflow = "hidden"
        document.addEventListener("keydown", onKey)
        return () => {
            document.body.style.overflow = prev
            document.removeEventListener("keydown", onKey)
        }
    }, [mobileOpen])

    const closeMobile = () => {
        setMobileOpen(false)
        menuBtnRef.current?.focus()
    }

    const isWidePage = location.pathname.startsWith("/calendar")

    if (me.isLoading || (me.data && profile.isLoading)) {
        return (
            <div className="flex min-h-screen bg-background">
                <div className="hidden w-60 border-r bg-card lg:block" />
                <div className={cn("mx-auto w-full px-4 py-6 sm:px-6 lg:px-8 lg:py-8", isWidePage ? "max-w-[1600px]" : "max-w-6xl")}>
                    <PanelSkeleton rows={6} />
                </div>
            </div>
        )
    }
    if (!me.data) return <Navigate to={`/signin?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
    const missing = missingSetup(me.data, profile.data)
    if (Object.values(missing).some(Boolean) && location.pathname !== "/settings") return <Navigate to="/welcome" replace />

    const signOut = async () => {
        await api.post("/auth/signout")
        qc.clear()
        window.location.assign("/signin")
    }

    const editingPost = location.pathname === "/" && /^#post-\d+$/.test(location.hash)
    const currentPage = NAV.find((n) => (n.to === "/" ? location.pathname === "/" : location.pathname.startsWith(n.to)))?.label ?? "Workspace"

    return (
        <div className="flex min-h-screen bg-background text-foreground">
            <aside className="sidebar sticky top-0 hidden h-screen w-60 shrink-0 border-r lg:block">
                <SidebarContent
                    me={me.data}
                    todoCount={todo.data?.length}
                    ideaCount={ideas.data?.length}
                    onSignOut={signOut}
                />
            </aside>

            {mobileOpen && (
                <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
                    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={closeMobile} />
                    <div className="sidebar relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r shadow-elevated">
                        <SidebarContent
                            me={me.data}
                            todoCount={todo.data?.length}
                            ideaCount={ideas.data?.length}
                            onClose={closeMobile}
                            onNavigate={() => setMobileOpen(false)}
                            onSignOut={signOut}
                        />
                    </div>
                </div>
            )}

            <div className="flex min-w-0 flex-1 flex-col">
                <header className={cn("sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background px-4 lg:hidden", editingPost && "hidden")}>
                    <Button
                        ref={menuBtnRef}
                        variant="ghost"
                        size="icon"
                        className="h-10 w-10 shrink-0 lg:hidden"
                        onClick={() => setMobileOpen(true)}
                        aria-label="Open navigation"
                    >
                        <Menu className="h-5 w-5" aria-hidden />
                    </Button>
                    <div className="flex min-w-0 items-center gap-2 text-sm">
                        <Logo className="h-5 w-5 shrink-0 lg:hidden" />
                        <span className="qw-wordmark truncate text-foreground lg:hidden">Quillwork</span>
                        <span className="sr-only">{currentPage}</span>
                    </div>
                    <div className="ml-auto flex shrink-0 items-center gap-2.5">
                        <ThemeToggle className="hidden sm:inline-flex" />
                        <Button asChild size="sm" className="inline-flex">
                            <Link to="/ideas#add" aria-label="Create a new draft">
                                <span className="inline-flex items-center gap-1">
                                    <Plus className="h-3.5 w-3.5" aria-hidden /> New draft
                                </span>
                            </Link>
                        </Button>
                    </div>
                </header>

                <main className={cn("mx-auto w-full flex-1 px-4 pt-6 pb-28 sm:px-6 lg:px-8 lg:py-8", isWidePage ? "max-w-[1600px]" : "max-w-6xl")}>
                    <Outlet />
                </main>
                <nav aria-label="Mobile workspace" className={cn("qw-bottom-nav fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-card lg:hidden", editingPost && "hidden")}>
                    {NAV.map(({ to, label, icon: Icon }) => {
                        const count = to === "/" ? todo.data?.length : to === "/ideas" ? ideas.data?.length : undefined
                        return (
                            <NavLink key={to} end={to === "/"} to={to} className={({ isActive }) => cn("relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium", isActive ? "bg-accent/35 text-primary" : "text-muted-foreground")}>
                                <span className="relative inline-flex">
                                    <Icon className="h-5 w-5" aria-hidden />
                                    {count !== undefined && count > 0 && (
                                        <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 tabular-nums text-primary-foreground">
                                            {count}
                                        </span>
                                    )}
                                </span>
                                {label}
                            </NavLink>
                        )
                    })}
                </nav>
            </div>
        </div>
    )
}
