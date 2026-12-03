import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { WalkthroughLetterView } from '../../components/WalkthroughLetterView'
import { getReceivedWalkthrough, type Walkthrough } from '../../lib/api'

// The teacher's copy of a walkthrough letter a supervisor sent, read-only.
// Listed under "From my supervisor" (/observations).

export default function ReceivedWalkthrough() {
  const { id } = useParams()
  const [w, setW] = useState<Walkthrough | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!id) return
    getReceivedWalkthrough(id)
      .then(setW)
      .catch((e: Error) => setError(e.message))
  }, [id])
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
      <Link to="/observations" className="text-sm text-ink-soft hover:text-forest">
        ← From my supervisor
      </Link>
      {error && <p className="text-sm text-terracotta-600">{error}</p>}
      {!w && !error && <p className="text-sm text-ink-soft">Loading...</p>}
      {w?.letter && <WalkthroughLetterView walkthrough={w} letter={w.letter} />}
    </div>
  )
}
