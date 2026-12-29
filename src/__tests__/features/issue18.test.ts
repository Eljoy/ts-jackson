import {
  deserialize,
  JsonProperty,
  RequiredPropertyError,
  safeDeserialize,
  safeSerialize,
  Serializable,
  serialize,
  TypeMismatchError,
} from '../../../index'

const camelToSnakeCase = (propertyName: string) =>
  propertyName.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)

describe('Issue #18', () => {
  describe('serialize() with an unset paths property', () => {
    @Serializable()
    class Revision {
      @JsonProperty({ paths: ['id', 'meta.rev'] })
      idAndRevision?: [string, number]

      @JsonProperty()
      name?: string
    }

    test('does not throw when the paths property is undefined', () => {
      const rev = new Revision()
      rev.name = 'draft'
      expect(() => serialize(rev)).not.toThrow()
      expect(serialize(rev).name).toBe('draft')
    })

    test('does not throw when the paths property is null', () => {
      const rev = new Revision()
      rev.idAndRevision = null as unknown as [string, number]
      rev.name = 'draft'
      expect(() => serialize(rev)).not.toThrow()
      expect(JSON.parse(JSON.stringify(serialize(rev)))).toStrictEqual({
        id: null,
        meta: { rev: null },
        name: 'draft',
      })
    })

    test('safeSerialize succeeds when the paths property is undefined', () => {
      const rev = new Revision()
      rev.name = 'draft'
      const result = safeSerialize(rev)
      expect(result.success).toBe(true)
    })

    test('still writes every path when the paths property is set', () => {
      const rev = new Revision()
      rev.idAndRevision = ['abc', 3]
      rev.name = 'draft'
      expect(serialize(rev)).toStrictEqual({
        id: 'abc',
        meta: { rev: 3 },
        name: 'draft',
      })
    })
  })

  describe('TypeMismatchError.path with formatPropertyName', () => {
    @Serializable({ formatPropertyName: camelToSnakeCase, strict: true })
    class Token {
      @JsonProperty({ type: String })
      accessToken!: string
    }

    test('reports the formatted JSON path', () => {
      let caught: unknown
      try {
        deserialize({ access_token: 42 }, Token)
      } catch (error) {
        caught = error
      }
      expect(caught).toBeInstanceOf(TypeMismatchError)
      const mismatch = caught as TypeMismatchError
      expect(mismatch.path).toBe('access_token')
      expect(mismatch.message).toContain("(path: 'access_token')")
    })

    test('keeps an explicit path', () => {
      @Serializable({ formatPropertyName: camelToSnakeCase, strict: true })
      class Explicit {
        @JsonProperty({ path: 'custom.key', type: String })
        someValue!: string
      }
      let caught: unknown
      try {
        deserialize({ custom: { key: 1 } }, Explicit)
      } catch (error) {
        caught = error
      }
      expect(caught).toBeInstanceOf(TypeMismatchError)
      expect((caught as TypeMismatchError).path).toBe('custom.key')
    })
  })

  describe('safeDeserialize collects nested errors', () => {
    @Serializable()
    class Album {
      @JsonProperty({ required: true }) id!: string
      @JsonProperty({ required: true }) title!: string
    }

    @Serializable()
    class Track {
      @JsonProperty({ type: Album }) album!: Album
    }

    const propertyNames = (errors: Error[]) =>
      errors.map((e) => (e as { propertyName?: string }).propertyName)

    test('collects every error inside a nested serializable property', () => {
      const result = safeDeserialize({ album: {} }, Track)
      expect(result.success).toBe(false)
      if (result.success === false) {
        expect(propertyNames(result.errors)).toStrictEqual(['id', 'title'])
        expect(result.errors[0]).toBeInstanceOf(RequiredPropertyError)
      }
    })

    test('collects every error inside array items', () => {
      @Serializable()
      class Playlist {
        @JsonProperty({ type: Array, elementType: Album }) albums!: Album[]
      }
      const result = safeDeserialize({ albums: [{}, { id: 'a' }] }, Playlist)
      expect(result.success).toBe(false)
      if (result.success === false) {
        expect(propertyNames(result.errors)).toStrictEqual([
          'id',
          'title',
          'title',
        ])
      }
    })

    test('nested deserialize still throws on the first error', () => {
      expect(() => deserialize({ album: {} }, Track)).toThrow(
        RequiredPropertyError
      )
    })

    test('valid nested objects still deserialize', () => {
      const result = safeDeserialize({ album: { id: 'a', title: 't' } }, Track)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.album).toBeInstanceOf(Album)
        expect(result.data.album.title).toBe('t')
      }
    })
  })
})
