import { useReducer, useState } from 'react'
import {
  builtinBanks,
  loadCustomBanks,
  saveCustomBanks,
  type WordBank,
} from './banks'
import { prepareAudio } from './audio'
import Countdown from './Countdown'
import Ended from './Ended'
import ImportBank from './ImportBank'
import Playing from './Playing'
import { initialRound, roundReducer } from './round'
import Setup from './Setup'
import { useWakeLock } from './useWakeLock'

export default function Charades() {
  const [round, dispatch] = useReducer(roundReducer, initialRound)
  const [customBanks, setCustomBanks] = useState(loadCustomBanks)
  const [bankId, setBankId] = useState(builtinBanks[0].id)
  const [seconds, setSeconds] = useState(60)
  const [importing, setImporting] = useState(false)

  useWakeLock(round.phase === 'countdown' || round.phase === 'playing')

  const banks = [...builtinBanks, ...customBanks]
  const bank = banks.find(({ id }) => id === bankId) ?? builtinBanks[0]

  function start() {
    prepareAudio()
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
    return (
      <div className="fixed inset-0 z-50 bg-background">
        {round.phase === 'countdown' ? (
          <Countdown dispatch={dispatch} />
        ) : (
          <Playing round={round} dispatch={dispatch} />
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
