import net from 'node:net'
import http from 'node:http'
import https from 'node:https'
import dgram from 'node:dgram'
import dns from 'node:dns'

const deny = () => { process.stderr.write('UNEXPECTED_NETWORK\n'); process.exit(73) }
globalThis.fetch = deny
net.Socket.prototype.connect = deny
http.request = http.get = https.request = https.get = deny
dns.lookup = dns.resolve = dns.promises.lookup = dns.promises.resolve = deny
dgram.createSocket = deny
