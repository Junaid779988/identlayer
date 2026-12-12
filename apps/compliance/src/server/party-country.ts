/**
 * A party's countries changed between the moment the use case read them and
 * the moment the system port writes (countries pass, 11 December 2026): two
 * people correcting the same party at once. The second is refused rather
 * than overwriting the first without having seen it, so every event's
 * earlier value is the value that was really on record.
 */
export class PartyCountryMovedError extends Error {
  constructor() {
    super('The party\'s countries changed since they were read')
    this.name = 'PartyCountryMovedError'
  }
}
