function LoadErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-emerald-50 via-neutral-50 to-neutral-50 px-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-lg">
        <h1 className="text-lg font-semibold text-neutral-900">Couldn't load this session</h1>
        <p className="mt-2 text-sm text-rose-500">{message}</p>
        <button
          onClick={onRetry}
          className="mt-6 w-full cursor-pointer rounded-xl bg-amber-600 px-8 py-3 font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-amber-700 active:bg-amber-800"
        >
          Try again
        </button>
      </div>
    </div>
  )
}

export default LoadErrorScreen
