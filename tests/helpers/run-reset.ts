import { resetTransactionalTestData } from '../fixtures/reset-test-db'

async function main() {
  await resetTransactionalTestData()
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
