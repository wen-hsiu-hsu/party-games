import { useEffect, useReducer, useState } from 'react'
import {
  builtinBanks,
  loadCustomBanks,
  saveCustomBanks,
  type WordBank,
} from '@/games/banks'
import { prepareAudio } from './audio'
import Countdown from './Countdown'
import { enterLandscape, leaveLandscape, usePortrait } from './device'
import Ended from './Ended'
import ImportBank from './ImportBank'
import Playing from './Playing'
import RotatePrompt from './RotatePrompt'
import { initialRound, roundReducer } from './round'
import Setup from './Setup'
import { useWakeLock } from '@/lib/useWakeLock'

export default function Charades() {
  const [round, dispatch] = useReducer(roundReducer, initialRound)
  const [customBanks, setCustomBanks] = useState(loadCustomBanks)
  const [bankId, setBankId] = useState(builtinBanks[0].id)
  const [seconds, setSeconds] = useState(60)
  const [importing, setImporting] = useState(false)

  const portrait = usePortrait()
  const inRound = round.phase === 'countdown' || round.phase === 'playing'

  useWakeLock(inRound)

  useEffect(() => {
    if (inRound) return leaveLandscape
  }, [inRound])

  const banks = [...builtinBanks, ...customBanks]
  const bank = banks.find(({ id }) => id === bankId) ?? builtinBanks[0]

  function start() {
    prepareAudio()
    enterLandscape()
    dispatch({ type: 'start', words: bank.words, seconds })
  }

  function updateCustomBanks(next: WordBank[]) {
    setCustomBanks(next)
    saveCustomBanks(next)
  }

  function saveImported(imported: { name: string; words: string[] }) {
    const id = `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    updateCustomBanks([...customBanks, { id, ...imported, custom: true }])
    setBankId(id)
    setImporting(false)
  }

  function deleteBank(target: WordBank) {
    if (!window.confirm(`刪除題庫「${target.name}」？`)) return
    updateCustomBanks(customBanks.filter(({ id }) => id !== target.id))
    if (bankId === target.id) setBankId(builtinBanks[0].id)
  }

  if (round.phase === 'countdown' || round.phase === 'playing') {
    const counting = round.phase === 'countdown'
    return (
      <div className="fixed inset-0 z-50 bg-background">
        {counting ? (
          !portrait && <Countdown dispatch={dispatch} />
        ) : (
          <Playing round={round} dispatch={dispatch} active={!portrait} />
        )}
        {portrait && (
          <RotatePrompt
            leaveLabel={counting ? '取消' : '結束'}
            onLeave={() => dispatch({ type: counting ? 'reset' : 'timeUp' })}
          />
        )}
      </div>
    )
  }
  if (round.phase === 'ended') {
    return (
      <Ended
        results={round.results}
        onAgain={start}
        onSetup={() => dispatch({ type: 'reset' })}
      />
    )
  }
  if (importing) return <ImportBank onSave={saveImported} onCancel={() => setImporting(false)} />
  return (
    <Setup
      banks={banks}
      bankId={bank.id}
      seconds={seconds}
      onBank={setBankId}
      onSeconds={setSeconds}
      onDeleteBank={deleteBank}
      onImport={() => setImporting(true)}
      onStart={start}
    />
  )
}
