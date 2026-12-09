'use strict';
/* ============================================================================
 * ws-mini.js — RFC 6455 最小 WebSocket 服务端（零 npm 依赖）
 *
 * 为什么不用 ws / Colyseus：07-server 只有 express 一个依赖，且本项目要求
 * 离线可跑。这里只实现联机需要的子集：
 *   - 握手（Sec-WebSocket-Accept）
 *   - 文本帧 / 二进制帧 / 连续帧分片
 *   - ping / pong / close
 *   - 服务端发送（不 mask）
 *   - TCP 粘包与半包安全
 * 不支持：扩展协商、permessage-deflate、TLS（由外层反向代理负责）。
 * ==========================================================================*/
const crypto = require('crypto');
const { EventEmitter } = require('events');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const OP = { CONT: 0x0, TEXT: 0x1, BIN: 0x2, CLOSE: 0x8, PING: 0x9, PONG: 0xA };

class WsServer extends EventEmitter {
  constructor() { super(); this.clients = new Set(); }

  /** 挂到 Node http.Server 的 upgrade 事件 */
  attach(server, path) {
    server.on('upgrade', (req, socket, head) => {
      let pathname = '';
      try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (e) { pathname = req.url || ''; }
      if (path && pathname !== path) { socket.destroy(); return; }
      const key = req.headers['sec-websocket-key'];
      const up = String(req.headers['upgrade'] || '').toLowerCase();
      if (up !== 'websocket' || !key || String(req.headers['sec-websocket-version']) !== '13') {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        socket.destroy(); return;
      }
      const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
        'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n'
      );
      socket.setNoDelay(true);
      const conn = new WsConn(socket, req);
      this.clients.add(conn);
      conn.on('close', () => this.clients.delete(conn));
      if (head && head.length) conn._feed(head);
      this.emit('connection', conn, req);
    });
    return this;
  }
}

class WsConn extends EventEmitter {
  constructor(socket, req) {
    super();
    this.socket = socket; this.req = req;
    this.buf = Buffer.alloc(0);
    this.frag = null;          // { op, chunks: [] }
    this.closed = false;
    this.alive = true;
    socket.on('data', d => this._feed(d));
    socket.on('error', () => this.close(1006));
    // upgrade 交出的 socket 是 allowHalfOpen：對端只發 FIN 時不會觸發 'close'，
    // 必須同時監聽 'end'，否則房主轉移 / 90 秒重連窗口 / 觀戰判定全部不會發生。
    socket.on('end', () => this.close(1006));
    socket.on('close', () => { if (!this.closed) { this.closed = true; this.emit('close'); } });
  }

  _feed(data) {
    if (this.closed) return;
    this.buf = this.buf.length ? Buffer.concat([this.buf, data]) : Buffer.from(data);
    // 单连接限速：缓冲区超过 1MB 视为异常
    if (this.buf.length > 1024 * 1024) { this.close(1009); return; }
    for (;;) {
      const frame = this._readFrame();
      if (!frame) break;
      this._handle(frame);
      if (this.closed) break;
    }
  }

  _readFrame() {
    const b = this.buf;
    if (b.length < 2) return null;
    const b0 = b[0], b1 = b[1];
    const fin = !!(b0 & 0x80), op = b0 & 0x0F, masked = !!(b1 & 0x80);
    let len = b1 & 0x7F, off = 2;
    if (len === 126) { if (b.length < 4) return null; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) {
      if (b.length < 10) return null;
      const hi = b.readUInt32BE(2), lo = b.readUInt32BE(6);
      if (hi !== 0 || lo > 0x7FFFFFFF) { this.close(1009); return null; }
      len = lo; off = 10;
    }
    let mask = null;
    if (masked) { if (b.length < off + 4) return null; mask = b.subarray(off, off + 4); off += 4; }
    if (b.length < off + len) return null;
    let payload = Buffer.from(b.subarray(off, off + len));
    if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
    this.buf = b.subarray(off + len);
    return { fin, op, payload };
  }

  _handle(f) {
    if (f.op === OP.PING) { this._send(OP.PONG, f.payload); return; }
    if (f.op === OP.PONG) { this.alive = true; return; }
    if (f.op === OP.CLOSE) { this.close(1000); return; }
    if (f.op === OP.CONT) {
      if (!this.frag) return;                    // 孤立的连续帧，丢弃
      this.frag.chunks.push(f.payload);
      if (f.fin) {
        const op = this.frag.op, payload = Buffer.concat(this.frag.chunks);
        this.frag = null;
        this._emitMessage(op, payload);
      }
      return;
    }
    if (f.op === OP.TEXT || f.op === OP.BIN) {
      if (!f.fin) { this.frag = { op: f.op, chunks: [f.payload] }; return; }
      this._emitMessage(f.op, f.payload);
    }
  }

  _emitMessage(op, payload) {
    if (op === OP.TEXT) this.emit('message', payload.toString('utf8'), false);
    else if (op === OP.BIN) this.emit('message', payload, true);
  }

  _send(op, payload) {
    if (this.closed || !this.socket.writable) return;
    const len = payload.length;
    let head;
    if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
    else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[1] = 127; head.writeUInt32BE(0, 2); head.writeUInt32BE(len, 6); }
    head[0] = 0x80 | op;
    try { this.socket.write(Buffer.concat([head, payload])); } catch (e) { this.close(1006); }
  }

  send(text) { this._send(OP.TEXT, Buffer.isBuffer(text) ? text : Buffer.from(String(text), 'utf8')); }
  sendBinary(buf) { this._send(OP.BIN, Buffer.isBuffer(buf) ? buf : Buffer.from(buf)); }
  ping() { this.alive = false; this._send(OP.PING, Buffer.alloc(0)); }
  close(code) {
    if (this.closed) return;
    this.closed = true;
    const c = code || 1000, p = Buffer.alloc(2);
    p.writeUInt16BE(c, 0);
    try { this._send(OP.CLOSE, p); } catch (e) { /* ignore */ }
    try { this.socket.end(); } catch (e) { /* ignore */ }
    this.emit('close');
  }
}

module.exports = { WsServer, WsConn, OP };
