import { spawn } from 'node:child_process'

const mode = process.argv.slice(2).join(' ')

const COMMANDS = {
  typecheck: ['pnpm', ['typecheck']],
  test: ['pnpm', ['test']],
  'test-payment-vitest': ['pnpm', ['exec', 'vitest', 'run', 'tests/payment']],
  'pw-payment': ['pnpm', ['exec', 'playwright', 'test', '--project=setup', '--project=payment']],
  'pw-e2e': ['pnpm', ['exec', 'playwright', 'test', '--project=setup', '--project=desktop-e2e']],
  'pw-mobile': [
    'pnpm',
    ['exec', 'playwright', 'test', '--project=setup', '--project=mobile-320', '--project=mobile-390', '--project=tablet-768'],
  ],
  'pw-a11y': ['pnpm', ['exec', 'playwright', 'test', '--project=setup', '--project=accessibility']],
  'pw-all': ['pnpm', ['exec', 'playwright', 'test']],
}

const PLAN =
  mode === 'payment'
    ? ['test-payment-vitest', 'pw-payment']
    : mode === 'all'
      ? ['typecheck', 'test', 'pw-all']
      : process.argv.slice(2)

function runStep(stepName) {
  const entry = COMMANDS[stepName]
  if (!entry) {
    console.error(`[run-script-chain] Unknown step "${stepName}"`)
    process.exit(1)
  }
  const [cmd, args] = entry
  return new Promise((resolve, reject) => {
    console.log(`\n[qa-runner] Running: ${cmd} ${args.join(' ')}`)
    const child = spawn(cmd, args, {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    })
    child.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`Step "${stepName}" exited with code ${code}`))
    })
    child.on('error', reject)
  })
}

async function main() {
  for (const step of PLAN) {
    await runStep(step)
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
