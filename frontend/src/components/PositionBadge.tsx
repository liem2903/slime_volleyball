import type { TeamPosition } from '../types'

const POSITION_META: Record<TeamPosition, { label: string; name: string; solid: string; outline: string; assigned: string }> = {
  middle: {
    label: 'MID',
    name: 'Middle',
    solid: 'bg-violet-100 text-violet-700',
    outline: 'border border-violet-200 bg-white text-violet-600',
    assigned: 'bg-emerald-600 text-white',
  },
  oppo: {
    label: 'OPP',
    name: 'Opposite',
    solid: 'bg-sky-100 text-sky-700',
    outline: 'border border-sky-200 bg-white text-sky-600',
    assigned: 'bg-emerald-600 text-white',
  },
  outside: {
    label: 'OH',
    name: 'Outside',
    solid: 'bg-fuchsia-100 text-fuchsia-700',
    outline: 'border border-fuchsia-200 bg-white text-fuchsia-600',
    assigned: 'bg-emerald-600 text-white',
  },
  lib: {
    label: 'LIB',
    name: 'Libero',
    solid: 'bg-teal-100 text-teal-700',
    outline: 'border border-teal-200 bg-white text-teal-600',
    assigned: 'bg-emerald-600 text-white',
  },
  setter: {
    label: 'SET',
    name: 'Setter',
    solid: 'bg-amber-100 text-amber-700',
    outline: 'border border-amber-200 bg-white text-amber-600',
    assigned: 'bg-emerald-600 text-white',
  },
}

const EMPHASIS_LABEL: Record<'primary' | 'secondary' | 'assigned', string> = {
  primary: 'Primary',
  secondary: 'Secondary',
  assigned: 'Assigned',
}

function PositionBadge({
  position,
  emphasis,
}: {
  position: TeamPosition
  emphasis: 'primary' | 'secondary' | 'assigned'
}) {
  const meta = POSITION_META[position]
  const style = emphasis === 'primary' ? meta.solid : emphasis === 'secondary' ? meta.outline : meta.assigned

  return (
    <span
      title={`${EMPHASIS_LABEL[emphasis]} position: ${meta.name}`}
      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${style}`}
    >
      {meta.label}
    </span>
  )
}

export default PositionBadge
