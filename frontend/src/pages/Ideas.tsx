import { useEffect } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Lightbulb, Trash2 } from "lucide-react"
import ConfirmButton from "@/components/ConfirmButton"
import IdeaComposer from "@/components/IdeaComposer"
import NextDraftCard from "@/components/NextDraftCard"
import PageHeader from "@/components/PageHeader"
import Panel, { PanelSkeleton } from "@/components/Panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useIdeas, useMe } from "@/lib/queries"
import { Link, useLocation } from "react-router-dom"

export default function Ideas() {
    const qc = useQueryClient()
    const { hash, key } = useLocation()
    useEffect(() => {
        if (hash === "#add") document.getElementById("add")?.scrollIntoView({ block: "start" })
    }, [hash, key])
    const { data: me } = useMe()
    const { data, isLoading } = useIdeas()
    const remove = useMutation({
        mutationFn: (id: number) => api.delete(`/ideas/${id}`),
        onSuccess: () => qc.invalidateQueries({ queryKey: ["ideas"] }),
    })

    return (
        <div className="space-y-6">
            <PageHeader
                title="Ideas"
                description="Scheduled drafts consume the oldest queued idea first. When the queue is empty, Quillwork rotates through your least recently used topics."
            />

            <div className="grid gap-6 xl:grid-cols-12 xl:items-start">
                <div className="xl:order-2 xl:col-span-5">
                    <Panel
                        id="add"
                        title="Add or generate ideas"
                        description="Draft immediately, queue multiple lines, or ask Gemini for fresh angles."
                    >
                        <IdeaComposer />
                    </Panel>
                </div>

                <div className="space-y-6 xl:order-1 xl:col-span-7">
                    {me && <NextDraftCard timeZone={me.timezone} />}
                    <Panel
                        id="queue"
                        title="Up next queue"
                        description="Processed in FIFO order ahead of each scheduled publishing slot."
                        badge={
                            data ? (
                                <Badge variant="secondary" className="tabular-nums">
                                    {data.length} queued
                                </Badge>
                            ) : null
                        }
                    >
                        {isLoading ? (
                            <PanelSkeleton rows={4} />
                        ) : !data?.length ? (
                            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                                <div className="mb-4 rounded-full border bg-muted/50 p-3 text-muted-foreground">
                                    <Lightbulb className="h-5 w-5" aria-hidden />
                                </div>
                                <p className="text-sm font-medium text-foreground">Your idea queue is empty</p>
                                <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                                    Upcoming scheduled drafts will automatically rotate through your configured topics until you save new ideas.
                                </p>
                                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                                    <Button
                                        asChild
                                        className="min-h-9"
                                    >
                                        <Link to="/ideas#add">Draft your first idea</Link>
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <ol className="divide-y">
                                {data.map((i, n) => (
                                    <li key={i.id} className="flex items-start gap-3.5 px-5 py-3.5 text-sm transition-colors hover:bg-muted/25">
                                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-xs font-semibold tabular-nums text-muted-foreground">
                                            {n + 1}
                                        </span>
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <p className="leading-relaxed text-foreground">{i.text}</p>
                                            {n === 0 && (
                                                <span className="inline-block rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold">
                                                    Next scheduled draft
                                                </span>
                                            )}
                                        </div>
                                        <ConfirmButton
                                            size="icon"
                                            variant="ghost"
                                            confirmVariant="destructive"
                                            disabled={remove.isPending}
                                            title="Remove this idea?"
                                            description="It will be removed from your upcoming queue. This can't be undone."
                                            confirmLabel="Remove"
                                            onConfirm={() => remove.mutate(i.id)}
                                            aria-label={`Remove idea: ${i.text}`}
                                            className="h-10 w-10 shrink-0 text-muted-foreground hover:text-destructive sm:h-9 sm:w-9"
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden />
                                        </ConfirmButton>
                                    </li>
                                ))}
                            </ol>
                        )}
                    </Panel>
                </div>
            </div>
        </div>
    )
}
