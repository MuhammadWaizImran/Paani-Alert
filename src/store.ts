import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common'
import { PrismaClient, Prisma, Ticket } from '@prisma/client'
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { Actor } from './contracts'
import { ownerSession } from './owner'
export const local = process.env.PAANI_LOCAL === '1'
export type Tx = Prisma.TransactionClient
export const person = (i: number) =>
  '00000000-0000-4000-8000-' + String(i).padStart(12, '0')
const members = ['citizen', 'admin', 'tech', 'tech2', 'citizen2']
export const bucket = process.env.STORAGE_BUCKET || 'paani-evidence'
@Injectable()
export class Store extends PrismaClient {
  cloud = local
    ? null
    : createClient(
        process.env.SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      )
  secrets: Record<string, string> = local
    ? JSON.parse(readFileSync('.local/local.json', 'utf8')).tokens
    : {}
  mediaDir = process.env.MEDIA_DIR || '.local/evidence'
  async onModuleInit() {
    await this.$connect()
    if (local) {
      await mkdir(this.mediaDir, { recursive: true })
      for (const [i, name] of members.entries())
        await this.member.upsert({
          where: { id: person(i + 1) },
          update: {},
          create: { id: person(i + 1), name, role: name.replace('2', '') },
        })
    }
  }
  async onModuleDestroy() {
    await this.$disconnect()
  }
  async auth(token: string): Promise<Actor> {
    if (!token) throw new UnauthorizedException()
    let uid: string
    if (this.cloud) {
      const { data, error } = await this.cloud.auth.getUser(token)
      if (error || !data.user) throw new UnauthorizedException()
      uid = data.user.id
      if(uid===process.env.SUPABASE_ADMIN_ID && !data.user.email_confirmed_at)
        throw new ForbiddenException()
      await this.member.upsert({
        where: { id: uid },
        create: { id: uid, name: 'Resident' },
        update: {},
      })
    } else if(ownerSession(token)){
      uid=person(2)
    } else {
      const i = members.findIndex((n) => this.secrets[n] === token)
      if (i < 0) throw new UnauthorizedException()
      uid = person(i + 1)
    }
    const m = await this.member.findUnique({ where: { id: uid } })
    if (!m?.active) throw new ForbiddenException()
    if(m.role==='admin' && uid!==(local?person(2):process.env.SUPABASE_ADMIN_ID))
      throw new ForbiddenException()
    return { id: uid, role: m.role }
  }
  // Serialize short transitions for the pilot. Never wait on a model or upload inside a transaction.
  async change<T>(work: (tx: Tx) => Promise<T>) {
    return this.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(402407)`
        return work(tx)
      },
      { maxWait: 10000, timeout: 15000 },
    )
  }
  async prepare(encoded: string[]) {
    const images: Buffer[] = []
    for (const data of encoded) {
      try {
        const img = sharp(Buffer.from(data, 'base64'), {
          limitInputPixels: 24000000,
        })
        const meta = await img.metadata()
        if (
          !['jpeg', 'png', 'webp'].includes(meta.format || '') ||
          !meta.width ||
          meta.width < 16 ||
          meta.height! < 16
        )
          throw Error()
        images.push(
          await img
            .rotate()
            .resize({
              width: 1440,
              height: 1440,
              fit: 'inside',
              withoutEnlargement: true,
            })
            .webp({ quality: 80 })
            .toBuffer(),
        )
      } catch {
        throw new BadRequestException(
          'Expected a valid JPEG, PNG or WebP image up to 24 MP',
        )
      }
    }
    return images
  }
  async savePhotos(
    id: string,
    photos: string[],
    commit: (paths: string[]) => Promise<Ticket | undefined>,
  ) {
    const images = await this.prepare(photos),
      paths: string[] = []
    let saved = false
    try {
      for (const img of images) {
        const path = id + '-' + randomUUID() + '.webp'
        if (this.cloud) {
          const { error } = await this.cloud.storage
            .from(bucket)
            .upload(path, img, { contentType: 'image/webp' })
          if (error)
            throw new ServiceUnavailableException('Private storage unavailable')
        } else await writeFile(this.mediaDir + '/' + path, img, { flag: 'wx' })
        paths.push(path)
      }
      const result = await commit(paths)
      saved = !!result
      return result
    } finally {
      if (!saved && paths.length) {
        if (this.cloud)
          await this.cloud.storage
            .from(bucket)
            .remove(paths)
            .catch(() => {})
        else
          await Promise.allSettled(
            paths.map((p) => unlink(this.mediaDir + '/' + p)),
          )
      }
    }
  }
  async bytes(path: string) {
    if (!this.cloud) return readFile(this.mediaDir + '/' + path)
    const { data, error } = await this.cloud.storage.from(bucket).download(path)
    if (error) throw new ServiceUnavailableException('Media missing')
    return Buffer.from(await data.arrayBuffer())
  }
}
export function allow(a: Actor, ...roles: string[]) {
  if (!roles.includes(a.role)) throw new ForbiddenException()
}
export function scope(a: Actor) {
  return a.role === 'admin'
    ? {}
    : a.role === 'tech'
      ? { tech: a.id }
      : { owner: a.id }
}
