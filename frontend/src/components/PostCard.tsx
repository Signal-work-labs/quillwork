import { useState } from "react"
import { Link } from "react-router-dom"
import { CalendarClock, Copy, Eye, ExternalLink, ImagePlus, PenLine, RefreshCw, Send, Sparkles, Trash2 } from "lucide-react"
import ConfirmButton from "@/components/ConfirmButton"
import Notice from "@/components/Notice"
import StatusChip from "@/components/StatusChip"
import { Button } from "@/components/ui/button"
import { Input, Textarea } from "@/components/ui/input"
import { errorMessage, formatSlot, PLACEHOLDER, toLocalInputValue, type Post, type PostAction } from "@/lib/api"
import { usePostAction } from "@/lib/queries"
import { cn } from "@/lib/utils"

const MAX = 3000

function authorInitials(name: string): string {
    const parts = name.trim().split(/\s+/)
    return parts.length > 1 ? (parts[0][0] + parts[1][0]).toUpperCase() : name.slice(0, 2).toUpperCase() || "LI"
}

/** One post card. Keyed by id and text by parent so server regeneration resets local edits cleanly. */
export default function PostCard({ post, timeZone, authorName = "Your Profile", compact = false, mobileEditor = false }: { post: Post; timeZone: string; authorName?: string; compact?: boolean; mobileEditor?: boolean }) {
    const [text, setText] = useState(post.text ?? "")
    const [feedback, setFeedback] = useState("")
    const [linkedinUrl, setLinkedinUrl] = useState("")
    const [xText, setXText] = useState(post.x_text ?? "")
    const [mode, setMode] = useState<"edit" | "preview">("edit")
    const [rescheduling, setRescheduling] = useState(false)
    const [scheduleInput, setScheduleInput] = useState(() => toLocalInputValue(post.slot, timeZone))
    const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null)
    const [copyMsg, setCopyMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null)
    const action = usePostAction(post.id)
    const editable = ["draft", "approved", "failed"].includes(post.status)
    const needsVerification = post.status === "needs_verification"
    const publishing = post.status === "publishing"
    const canReschedule = post.status !== "published" && !needsVerification && !publishing
    const approved = post.status === "approved"
    const reviewCopy = approved
        ? post.slot ? "Approved. It can publish automatically at the listed time." : "Approved, but no publish time is set."
        : post.status === "failed"
            ? "Review the error above. If the post may have reached LinkedIn, check your feed before posting again."
            : post.slot ? "Approval queues this draft for its listed time. It does not publish it immediately." : "Approval saves your decision. Set a time to queue it for automatic publishing."
    const slotText = formatSlot(post.slot, timeZone)
    const placeholder = text.match(PLACEHOLDER)?.[0]
    const tooLong = text.length > MAX
    const busy = action.isPending ? action.variables?.action : undefined

    const run = (a: PostAction, extra: { feedback?: string; x_text?: string; local_slot?: string; linkedin_url?: string; checked_not_published?: boolean } = {}) => {
        setMsg(null)
        action.mutate(
            { action: a, ...(editable && a !== "reschedule" ? { text } : {}), ...extra },
            {
                onSuccess: (r) => {
                    setMsg({ tone: (r.post.status === "failed" || r.post.status === "needs_verification") ? "error" : "ok", text: r.message })
                    if (a === "regenerate") setFeedback("")
                    if (a === "x") setXText(r.post.x_text ?? "")
                    if (a === "reschedule") setRescheduling(false)
                },
                onError: (e) => setMsg({ tone: "error", text: errorMessage(e) }),
            },
        )
    }

    const preview = (
        <div className="qw-post-preview rounded-lg border bg-card">
                        <div className="mb-3 flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                                {authorInitials(authorName)}
                            </div>
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-foreground">{authorName}</p>
                                <p className="text-xs text-muted-foreground">LinkedIn preview{post.published_at ? ` · Published ${formatSlot(post.published_at, timeZone)} · ${timeZone}` : ""}</p>
                            </div>
                        </div>
                        <p className="qw-post-copy whitespace-pre-wrap text-foreground">{editable ? text : post.text}</p>
                        {post.image_url && (
                            <div className="mt-3 overflow-hidden rounded-lg border bg-muted/20">
                                <img
                                    src={post.image_url}
                                    alt="Illustration for this post"
                                    loading="lazy"
                                    className="aspect-[16/10] max-h-96 w-full max-w-[460px] object-cover"
                                />
                            </div>
                        )}
                    </div>
    )

    if (compact) return (
        <article id={`post-${post.id}`} data-status={post.status} className="qw-queue-card scroll-mt-20 rounded-lg border bg-card" aria-labelledby={`post-title-${post.id}`}>
            <header className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                    <StatusChip status={post.status} />
                    <span className="qw-mono">{post.published_at ? formatSlot(post.published_at, timeZone) : slotText}</span>
                </div>
                <span className="qw-mono">{text.length.toLocaleString()} chars</span>
            </header>
            <h2 id={`post-title-${post.id}`} className="qw-post-title">{post.idea || post.topic || "Untitled post"}</h2>
            <p className="line-clamp-3 max-w-[65ch] whitespace-pre-line text-sm leading-relaxed">{post.text || "No post text yet."}</p>
            {post.error && <Notice tone="error">{post.error}</Notice>}
            {needsVerification && <Notice tone="error">Delivery uncertain. Verify your LinkedIn activity before retrying. Quillwork will not publish again automatically.</Notice>}
            {publishing && <p role="status" className="text-sm text-muted-foreground">Waiting for LinkedIn to confirm. Please don’t post another copy.</p>}
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
            <footer className="qw-card-actions">
                <p className="text-xs text-muted-foreground">{[post.topic && `Topic: ${post.topic}`, post.has_image && "Image attached"].filter(Boolean).join(" · ") || "LinkedIn"}</p>
                <div className="flex flex-wrap gap-2">
                    {post.status === "draft" && <>
                        <ConfirmButton variant="ghost" disabled={!!busy} title="Skip this draft?" description="It won’t be posted." confirmLabel="Skip draft" onConfirm={() => run("skip")}>Skip</ConfirmButton>
                        <ConfirmButton
                            variant="outline"
                            disabled={!!busy || !!placeholder || tooLong || !text.trim()}
                            title="Approve this LinkedIn draft?"
                            description={<>
                                <span className="block">{reviewCopy}</span>
                                <span className="my-3 block max-h-[35vh] overflow-y-auto whitespace-pre-wrap rounded-md border bg-card p-3 text-left text-foreground">{text}</span>
                                {post.image_url && <img src={post.image_url} alt="Illustration included with this draft" className="mb-2 max-h-36 max-w-full rounded-md" />}
                            </>}
                            confirmLabel="Approve draft"
                            onConfirm={() => run("approve")}
                        >{busy === "approve" ? "Approving…" : "Approve"}</ConfirmButton>
                    </>}
                    {post.status === "published" && post.linkedin_url && <Button variant="outline" asChild><a href={post.linkedin_url} target="_blank" rel="noreferrer">View on LinkedIn <ExternalLink className="h-4 w-4" aria-hidden /></a></Button>}
                    {post.status === "failed" && <Button asChild variant="outline"><Link to="/settings#linkedin">Check connection</Link></Button>}
                    <Button asChild variant={publishing ? "outline" : "default"}><Link to={`/#post-${post.id}`}>{needsVerification ? "Verify delivery" : editable ? "Review & edit" : "View details"}</Link></Button>
                </div>
            </footer>
        </article>
    )

    return (
        <article id={`post-${post.id}`} className={cn("qw-post scroll-mt-20 rounded-xl border bg-card", mobileEditor && "qw-mobile-editor")} aria-labelledby={`post-title-${post.id}`}>
            <header className="qw-post-header">
                <div className="min-w-0 space-y-1.5">
                    <p className="qw-post-kicker">LinkedIn / Post {post.id}</p>
                    <h2 id={`post-title-${post.id}`} className="qw-post-title">{post.idea || post.topic || "Untitled post"}</h2>
                    <div className="flex flex-wrap items-center gap-2">
                        <StatusChip status={post.status} />
                        <span className="qw-post-time">
                            {post.slot ? <time dateTime={post.slot}>{slotText} · {timeZone}</time> : slotText}
                        </span>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {canReschedule && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                                setScheduleInput(toLocalInputValue(post.slot, timeZone))
                                setRescheduling((v) => !v)
                            }}
                        >
                            <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                            {rescheduling ? "Close" : "Change date"}
                        </Button>
                    )}
                    {editable && (
                        <div role="group" aria-label="Post view mode" className="inline-flex flex-wrap rounded-md border border-input bg-background p-0.5">
                            <button
                                type="button"
                                onClick={() => setMode("edit")}
                                aria-pressed={mode === "edit"}
                                className={cn(
                                    "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                                    mode === "edit" ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
                                )}
                            >
                                <PenLine className="h-3 w-3" aria-hidden /> Edit
                            </button>
                            <button
                                type="button"
                                onClick={() => setMode("preview")}
                                aria-pressed={mode === "preview"}
                                className={cn(
                                    "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                                    mode === "preview" ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
                                )}
                            >
                                <Eye className="h-3 w-3" aria-hidden /> LinkedIn preview
                            </button>
                        </div>
                    )}
                </div>
            </header>

            <div className="qw-post-body">
                {rescheduling && canReschedule && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-3">
                        <label htmlFor={`slot-${post.id}`} className="text-xs font-medium text-foreground">
                            Schedule date & time ({timeZone})
                        </label>
                        <Input
                            id={`slot-${post.id}`}
                            type="datetime-local"
                            value={scheduleInput}
                            onChange={(e) => setScheduleInput(e.target.value)}
                            className="min-h-11 w-full min-w-0 max-w-full bg-background text-sm sm:w-auto"
                        />
                        <Button
                            type="button"
                            size="sm"
                            disabled={!!busy || !scheduleInput}
                            onClick={() => run("reschedule", { local_slot: scheduleInput })}
                        >
                            {busy === "reschedule" ? "Saving…" : "Save schedule"}
                        </Button>
                    </div>
                )}
                {post.error && !needsVerification && <Notice tone="error">{post.error}</Notice>}
                {publishing && <p className="text-sm text-muted-foreground" role="status">Waiting for LinkedIn to confirm. Please don’t post another copy.</p>}
                {needsVerification && (
                    <section className="space-y-3 rounded-lg border bg-muted/30 p-4" aria-labelledby={'verify-' + post.id}>
                        <h3 id={'verify-' + post.id} className="text-sm font-semibold">Did this post go live?</h3>
                        <p className="text-sm text-muted-foreground">
                            Check your LinkedIn profile. If it went live, use Copy link to post and paste the link below. Quillwork won’t post it again.
                        </p>
                        <label htmlFor={'linkedin-link-' + post.id} className="qw-post-label">LinkedIn post link</label>
                        <Input id={'linkedin-link-' + post.id} type="url" value={linkedinUrl} maxLength={2048}
                            onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://www.linkedin.com/…" className="bg-background" />
                        <div className="flex flex-wrap gap-2">
                            <Button disabled={!!busy || !linkedinUrl.trim()}
                                onClick={() => run("confirm_published", { linkedin_url: linkedinUrl.trim() })}>Mark as published</Button>
                            <ConfirmButton variant="outline" disabled={!!busy} title="Return to drafts?"
                                description="Only continue if you checked your LinkedIn profile and this post isn’t live. This won’t publish anything."
                                confirmLabel="I checked: it isn’t live"
                                onConfirm={() => run("confirm_not_published", { checked_not_published: true })}>
                                I don’t see it on LinkedIn
                            </ConfirmButton>
                        </div>
                    </section>
                )}

                <div className={cn("qw-post-layout", editable && "qw-post-layout-review")}>
                <div className="min-w-0 space-y-3">
                {editable && mode === "edit" ? (
                    <div className="space-y-2">
                        <label htmlFor={`copy-${post.id}`} className="qw-post-label">Post text</label>
                        <Textarea
                            id={`copy-${post.id}`}
                            aria-describedby={`copy-hint-${post.id}`}
                            aria-invalid={tooLong || !!placeholder}
                            rows={Math.min(16, Math.max(6, text.split("\n").length + 1))}
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            className="qw-post-copy qw-post-input resize-y bg-background"
                        />
                        <div id={`copy-hint-${post.id}`} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            {placeholder ? (
                                <span className="font-medium text-gold">Fill in {placeholder} before approving or posting.</span>
                            ) : (
                                <span className="text-muted-foreground">{tooLong ? "Shorten the post to 3,000 characters or fewer." : "Plain text · LinkedIn-safe formatting"}</span>
                            )}
                            <span className={cn("tabular-nums text-muted-foreground", tooLong && "font-semibold text-destructive")}>
                                {text.length} / {MAX}
                            </span>
                        </div>
                    </div>
                ) : (
                    preview
                )}

                {editable && mode === "edit" && post.image_url && (
                    <div className="overflow-hidden rounded-lg border bg-muted/20 p-2">
                        <img
                            src={post.image_url}
                            alt="Illustration for this post"
                            loading="lazy"
                            className="aspect-[16/10] max-h-80 w-auto max-w-full rounded-md object-contain"
                        />
                    </div>
                )}

                </div>

                {editable && (
                    <aside className="min-w-0 space-y-4">
                        {mode === "edit" && <div className={cn("space-y-2", mobileEditor && "hidden lg:block")}><div className="flex flex-wrap items-center justify-between gap-2"><p className="qw-post-label">Live LinkedIn preview</p><span className="qw-mono">Updates as you type</span></div>{preview}</div>}
                        <section className="qw-post-review" aria-labelledby={`review-${post.id}`}>
                        <h3 id={`review-${post.id}`} className="qw-post-label">{approved ? "Approval recorded" : "Review this draft"}</h3>
                        <p className="text-sm leading-relaxed text-muted-foreground">{reviewCopy}</p>
                        {approved ? (
                            <Button disabled={!!busy} className={cn(mobileEditor && "hidden lg:inline-flex")} onClick={() => run("save")}>
                                {busy === "save" ? "Saving…" : "Save changes"}
                            </Button>
                        ) : (
                            <div className={cn("flex flex-wrap gap-2", mobileEditor && "hidden lg:flex")}>
                                <Button disabled={!!busy || !!placeholder || tooLong || !text.trim()} onClick={() => run("approve")}>
                                    {busy === "approve" ? "Approving…" : "Approve draft"}
                                </Button>
                                <Button variant="outline" disabled={!!busy} onClick={() => run("save")}>
                                    {busy === "save" ? "Saving…" : "Save edit"}
                                </Button>
                            </div>
                        )}
                        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
                        <div className="qw-post-publication">
                            <p className="qw-post-label">Publish or skip</p>
                            <div className="flex flex-wrap gap-2">
                                <ConfirmButton
                                    variant="outline"
                                    disabled={!!busy}
                                    title="Skip this slot?"
                                    description="It won't be posted. You can still write a draft for another slot."
                                    confirmLabel="Skip"
                                    onConfirm={() => run("skip")}
                                >
                                    Skip
                                </ConfirmButton>
                                <ConfirmButton
                                    variant="outline"
                                    confirmVariant="destructive"
                                    className={cn(mobileEditor && "hidden lg:inline-flex")}
                                    disabled={!!busy || !!placeholder || tooLong || !text.trim()}
                                    title="Post to LinkedIn now?"
                                    description="It goes live on your profile immediately, with the text as it is in the box."
                                    confirmLabel="Post now"
                                    onConfirm={() => run("post_now")}
                                >
                                    <Send className="h-3.5 w-3.5" aria-hidden />
                                    {busy === "post_now" ? "Posting…" : "Post now"}
                                </ConfirmButton>
                            </div>
                        </div>
                        </section>
                    </aside>
                )}
                </div>

                {editable && (
                    <details className="qw-post-tools" open>
                        <summary>Draft tools <span className="text-muted-foreground">Rewrite or manage images</span></summary>
                        <div className="space-y-3 pb-3">
                            <label htmlFor={`feedback-${post.id}`} className="qw-post-label">Rewrite feedback</label>
                            <div className="flex flex-col gap-2 sm:flex-row">
                                <Input
                                    id={`feedback-${post.id}`}
                                    placeholder="For example, start with the concrete story"
                                    value={feedback}
                                    onChange={(e) => setFeedback(e.target.value)}
                                    className="min-h-11 bg-background"
                                />
                                <Button variant="outline" disabled={!!busy} onClick={() => run("regenerate", { feedback })}>
                                    <RefreshCw className={cn("h-3.5 w-3.5", busy === "regenerate" && "animate-spin")} aria-hidden />
                                    {busy === "regenerate" ? "Writing…" : "Regenerate"}
                                </Button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button variant="outline" disabled={!!busy} onClick={() => run(post.has_image ? "image_remove" : "image")}>
                                    {post.has_image ? <Trash2 className="h-3.5 w-3.5" aria-hidden /> : <ImagePlus className="h-3.5 w-3.5" aria-hidden />}
                                    {busy === "image" ? "Drawing…" : post.has_image ? "Remove image" : "Add image"}
                                </Button>
                                {post.has_image && (
                                    <Button variant="outline" disabled={!!busy} onClick={() => run("image")}>
                                        <Sparkles className="h-3.5 w-3.5" aria-hidden />
                                        {busy === "image" ? "Drawing…" : "New image"}
                                    </Button>
                                )}
                            </div>
                        </div>
                    </details>
                )}

                {post.status === "published" && post.linkedin_url && (
                    <div>
                        <Button asChild size="sm" variant="outline">
                            <a href={post.linkedin_url} target="_blank" rel="noreferrer">
                                View on LinkedIn <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                            </a>
                        </Button>
                    </div>
                )}

                {post.text && (
                    <div className="space-y-2.5 border-t border-dashed pt-4">
                        {post.x_text || xText ? (
                            <>
                                <div className="flex items-center justify-between gap-2">
                                    <label htmlFor={`x-${post.id}`} className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                        X draft (manual sharing)
                                    </label>
                                    <span id={`x-hint-${post.id}`} className={cn("text-xs tabular-nums text-muted-foreground", xText.length > 280 && "font-semibold text-destructive")}>
                                        {xText.length} / 280
                                    </span>
                                </div>
                                <Textarea id={`x-${post.id}`} aria-describedby={`x-hint-${post.id}`} aria-invalid={xText.length > 280} rows={3} value={xText} onChange={(e) => setXText(e.target.value)} className="bg-background text-sm" />
                                <div className="flex flex-wrap items-center gap-2">
                                    <Button size="sm" variant="outline" onClick={async () => {
                                        try { await navigator.clipboard.writeText(xText); setCopyMsg({tone:"ok",text:"X draft copied. Quillwork does not publish to X automatically."}) }
                                        catch { setCopyMsg({tone:"error",text:"Could not copy automatically. Select and copy the text manually."}) }
                                    }}><Copy className="h-4 w-4" aria-hidden /> Copy X draft</Button>
                                    <Button asChild size="sm">
                                        <a href={`https://x.com/intent/tweet?text=${encodeURIComponent(xText)}`} target="_blank" rel="noreferrer">
                                            Share on X <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                                        </a>
                                    </Button>
                                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("save_x", { x_text: xText })}>
                                        Save X text
                                    </Button>
                                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("x")}>
                                        {busy === "x" ? "Writing…" : "Rewrite for X"}
                                    </Button>
                                </div>
                                {copyMsg && <Notice tone={copyMsg.tone}>{copyMsg.text}</Notice>}
                            </>
                        ) : (
                            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("x")}>
                                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                                {busy === "x" ? "Writing…" : "Make X version"}
                            </Button>
                        )}
                    </div>
                )}

                {!editable && msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
            </div>
            {mobileEditor && editable && <div role="group" aria-label="Draft actions" className="qw-bottom-nav fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 gap-2 border-t bg-card p-3 lg:hidden">
                <Button variant="outline" disabled={!!busy} onClick={() => run("save")}>{busy === "save" ? "Saving…" : approved ? "Save changes" : "Save edit"}</Button>
                {!approved ? <Button variant="outline" disabled={!!busy || !!placeholder || tooLong || !text.trim()} onClick={() => run("approve")}>{busy === "approve" ? "Approving…" : "Approve draft"}</Button> : <span className="flex items-center justify-center text-xs text-success">Approved</span>}
                <ConfirmButton disabled={!!busy || !!placeholder || tooLong || !text.trim()} title="Post to LinkedIn now?" description="It goes live immediately with the current text." confirmLabel="Post now" confirmVariant="destructive" onConfirm={() => run("post_now")}>{busy === "post_now" ? "Posting…" : "Post now"}</ConfirmButton>
            </div>}
        </article>
    )
}
