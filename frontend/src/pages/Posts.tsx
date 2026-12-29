import { useEffect, useMemo, useState } from "react"
import { Link, useLocation } from "react-router-dom"
import { ArrowLeft, CalendarDays, PenLine, Search } from "lucide-react"
import IdeaComposer from "@/components/IdeaComposer"
import NextDraftCard from "@/components/NextDraftCard"
import PageHeader from "@/components/PageHeader"
import { PanelMessage, PanelSkeleton } from "@/components/Panel"
import PostCard from "@/components/PostCard"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { errorMessage, type Post } from "@/lib/api"
import { useMe, usePosts } from "@/lib/queries"
import { cn } from "@/lib/utils"

type Tab = "review" | "approved" | "history"

function matchesQuery(p: Post, q: string): boolean {
    if (!q) return true
    const hay = `${p.text ?? ""} ${p.idea ?? ""} ${p.topic ?? ""} ${p.status}`.toLowerCase()
    return hay.includes(q)
}

export default function Posts() {
    const { data: me } = useMe()
    const todo = usePosts("todo")
    const history = usePosts("history")
    const { hash } = useLocation()
    const [selected, setSelected] = useState<{ hash: string; tab: Tab } | null>(null)
    const [query, setQuery] = useState("")

    const reviewPosts = useMemo(() => (todo.data ?? []).filter((p) => p.status !== "approved"), [todo.data])
    const approvedPosts = useMemo(() => (todo.data ?? []).filter((p) => p.status === "approved"), [todo.data])
    const failedCount = useMemo(() => (todo.data ?? []).filter((p) => p.status === "failed" || p.status === "needs_verification").length, [todo.data])

    const hashTab: Tab | null = !hash
        ? null
        : history.data?.some((p) => `#post-${p.id}` === hash)
            ? "history"
            : approvedPosts.some((p) => `#post-${p.id}` === hash)
                ? "approved"
                : reviewPosts.some((p) => `#post-${p.id}` === hash)
                    ? "review"
                    : null
    const tab: Tab = selected && selected.hash === hash ? selected.tab : (hashTab ?? "review")

    useEffect(() => {
        if (!hash || hash.startsWith("#post-")) { window.scrollTo({top: 0}); return }
        const el = document.getElementById(hash.slice(1))
        if (el) el.scrollIntoView({ behavior: "smooth" })
    }, [hash])

    if (!me) return null

    const focused = [...(todo.data ?? []), ...(history.data ?? [])].find(p => hash === `#post-${p.id}`)
    if (focused) return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2 border-b pb-3 sm:gap-4 sm:pb-4">
                <Button variant="outline" asChild><Link to="/"><ArrowLeft className="h-4 w-4" aria-hidden /> Back to posts</Link></Button>
                <h1 className="qw-page-heading text-[1.5rem] sm:text-[2.25rem]">{focused.status === "published" ? "Published post" : "Review & edit post"}</h1>
            </div>
            <PostCard mobileEditor key={`${focused.id}:${focused.text}`} post={focused} timeZone={me.timezone} authorName={me.name || me.email || "Your profile"} />
        </div>
    )

    // A stale deep link must not trap mobile users in editor navigation.
    if (/^#post-\d+$/.test(hash)) {
        return <section className="qw-editorial">
            <Button variant="outline" asChild className="w-fit"><Link to="/"><ArrowLeft className="h-4 w-4" aria-hidden /> Back to posts</Link></Button>
            {todo.isLoading || history.isLoading
                ? <PanelSkeleton rows={4} />
                : <PanelMessage alert>{todo.isError || history.isError ? "Could not load this post. Return to posts and try again." : "This post is no longer in your workspace."}</PanelMessage>}
        </section>
    }

    const q = query.trim().toLowerCase()
    const activeQuery = tab === "history" ? history : todo
    const activeList = (tab === "review" ? reviewPosts : tab === "approved" ? approvedPosts : history.data ?? []).filter((p) =>
        matchesQuery(p, q),
    )

    const tabs: { key: Tab; label: string; count: number }[] = [
        { key: "review", label: "Review queue", count: reviewPosts.length },
        { key: "approved", label: "Approved", count: approvedPosts.length },
        { key: "history", label: "History", count: history.data?.length ?? 0 },
    ]

    return (
        <div className="qw-editorial">
            <PageHeader
                actionsClassName="hidden lg:flex"
                title={tab === "history" ? "Posts — History" : "Posts"}
                description={tab === "history" ? "Archive of published LinkedIn posts and manual X drafts." : "Review LinkedIn drafts, approve upcoming posts, and see what has been published."}
                actions={
                    <div className="flex flex-wrap gap-2">
                        <Button asChild variant="outline"><Link to="/calendar"><CalendarDays className="h-4 w-4" aria-hidden /> Calendar</Link></Button>
                        <Button asChild><Link to="/ideas#add"><PenLine className="h-4 w-4" aria-hidden /> New draft</Link></Button>
                    </div>
                }
            />

            {tab !== "history" && <section id="new-idea" aria-label="Quick draft and idea intake" className="scroll-mt-20 rounded-md border bg-secondary">
                <IdeaComposer compact />
            </section>}
            <section className="space-y-4" aria-label="Post queue">
                <div className="flex flex-col gap-3 border-b md:flex-row md:items-center md:justify-between">
                    <div role="group" aria-label="Post status filter" className="qw-queue-filters">
                        {tabs.map((t) => (
                            <button
                                key={t.key}
                                type="button"
                                aria-pressed={tab === t.key}
                                onClick={() => setSelected({ hash, tab: t.key })}
                                className={cn(
                                    "inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors sm:min-h-10",
                                    tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                                )}
                            >
                                <span>{t.label}</span>
                                <span
                                    className={cn(
                                        "rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                                        tab === t.key ? "bg-card text-accent-foreground" : "bg-muted text-foreground",
                                    )}
                                >
                                    {t.count}
                                </span>
                            </button>
                        ))}
                    </div>

                    <div className="relative w-full md:w-64">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                        <Input
                            aria-label="Filter posts"
                            placeholder="Search drafts, topics, ideas…"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            className="min-h-11 bg-card pl-9 text-sm sm:min-h-10"
                        />
                    </div>
                </div>

                {tab === "review" && failedCount > 0 && (
                    <p className="text-sm font-medium text-destructive">{failedCount} {failedCount === 1 ? "post needs" : "posts need"} attention.</p>
                )}

                {activeQuery.isLoading ? (
                    <div className="rounded-xl border bg-card shadow-subtle">
                        <PanelSkeleton rows={4} />
                    </div>
                ) : activeQuery.isError ? (
                    <div className="rounded-xl border bg-card shadow-subtle">
                        <PanelMessage alert>{errorMessage(activeQuery.error)}</PanelMessage>
                    </div>
                ) : activeList.length === 0 ? (
                    <div className="rounded-xl border border-dashed bg-card/50 px-6 py-12 text-center">
                        <p className="text-sm font-medium text-foreground">
                            {q
                                ? "No posts match your filter."
                                : tab === "review"
                                    ? "Nothing awaiting review."
                                    : tab === "approved"
                                        ? "No approved posts waiting in the queue."
                                        : "No post history yet."}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {q
                                ? "Try clearing your search term or switching tabs."
                                : "New drafts appear automatically ahead of each scheduled slot, or write one under Quick draft & idea intake."}
                        </p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {activeList.map((p) => (
                            <PostCard compact key={`${p.id}:${p.text}`} post={p} timeZone={me.timezone} authorName={me.name || me.email || "Your Profile"} />
                        ))}
                    </div>
                )}
            </section>

            {tab !== "history" && <NextDraftCard timeZone={me.timezone} />}

        </div>
    )
}
