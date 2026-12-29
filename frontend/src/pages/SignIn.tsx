import { Link, Navigate, useSearchParams } from "react-router-dom"
import { ArrowRight } from "lucide-react"
import Logo from "@/components/Logo"
import Notice from "@/components/Notice"
import ThemeToggle from "@/components/ThemeToggle"
import { Button } from "@/components/ui/button"
import { signInUrl } from "@/lib/api"
import { useMe } from "@/lib/queries"

export default function SignIn() {
    const [params] = useSearchParams()
    const next = params.get("next") || "/"
    const error = params.get("error")
    const { data: me } = useMe()
    if (me) return <Navigate to={next} replace />
    return (
        <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-between px-4 py-8 sm:px-0 sm:py-12">
            <header className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2.5"><Logo /><span className="qw-wordmark">Quillwork</span></div><ThemeToggle /></header>
            <section className="my-auto py-8">
            <div className="space-y-6 rounded-xl border bg-card p-6 sm:p-8">
                <div className="space-y-2">
                    <h1 className="qw-page-heading">Sign in to your studio</h1>
                    <p className="text-sm leading-relaxed text-muted-foreground">Access your drafts, ideas and publishing calendar. Sign in with LinkedIn or Google.</p>
                </div>
                {error && <Notice tone="error">{error}</Notice>}
                <div className="grid gap-3 border-t pt-6">
                    <Button asChild size="lg" className="w-full justify-between">
                        <a href={signInUrl("linkedin", next)}>Continue with LinkedIn <ArrowRight className="h-4 w-4" aria-hidden /></a>
                    </Button>
                    <Button asChild size="lg" variant="outline" className="w-full justify-between">
                        <a href={signInUrl("google", next)}>Continue with Google <ArrowRight className="h-4 w-4" aria-hidden /></a>
                    </Button>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">LinkedIn sign-in connects posting permissions. Nothing publishes without your approval or explicit confirmation.</p>
                <footer className="flex flex-wrap justify-between gap-3 border-t pt-5 text-xs text-muted-foreground">
                    <span>Quillwork Editorial Studio</span>
                    <div className="flex gap-4"><Link className="underline underline-offset-4" to="/privacy">Privacy</Link><Link className="underline underline-offset-4" to="/terms">Terms</Link></div>
                </footer>
            </div>
            </section>
            <p className="text-center text-xs text-muted-foreground">Your ideas, written in your voice, posted on your schedule.</p>
        </main>
    )
}
