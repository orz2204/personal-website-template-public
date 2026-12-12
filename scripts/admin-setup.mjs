import crypto from 'node:crypto'
import fs from 'node:fs'

const pin = String(crypto.randomInt(100_000_000_000, 1_000_000_000_000))
const salt = crypto.randomBytes(32).toString('base64url')
const hash = crypto.createHmac('sha256', salt).update(pin).digest('hex')

fs.writeFileSync('.dev.vars', `ADMIN_PIN_HASH=${hash}\nPIN_SALT=${salt}\nSESSION_TTL_SECONDS=28800\n`)
console.log(`Local Admin PIN: ${pin}`)
console.log('Restart the development server after configuring local secrets.')
