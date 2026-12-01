// A person's name in its parts (the pre-defense panel: compound fields): first, middle, last, suffix.
const { readSuffix, fullName, formalName, clean } = require('../utils/personName')

describe('person names', () => {
  test('the suffix is read from the list, however it was typed', () => {
    expect(readSuffix('')).toBe('')
    expect(readSuffix(undefined)).toBe('')
    expect(readSuffix('jr')).toBe('Jr.')
    expect(readSuffix('SR.')).toBe('Sr.')
    expect(readSuffix('iii')).toBe('III')
    expect(readSuffix('Esq.')).toBeNull()
  })

  test('the full name uses the middle initial and the suffix', () => {
    expect(fullName({ firstName: 'Juan', middleName: 'santos', lastName: 'Dela Cruz', suffix: 'Jr.' })).toBe('Juan S. Dela Cruz Jr.')
    expect(fullName({ firstName: 'Ana', middleName: '', lastName: 'Reyes', suffix: '' })).toBe('Ana Reyes')
    expect(fullName(null)).toBe('')
  })

  test('sheets list people last name first', () => {
    expect(formalName({ firstName: 'Juan', middleName: 'Santos', lastName: 'Dela Cruz', suffix: 'Jr.' })).toBe('Dela Cruz, Juan S. Jr.')
    expect(formalName({ firstName: 'Ana', lastName: 'Reyes' })).toBe('Reyes, Ana')
  })

  test('extra spaces are tidied and long names cut', () => {
    expect(clean('  Maria   Luisa ')).toBe('Maria Luisa')
    expect(clean('x'.repeat(80))).toHaveLength(60)
  })
})
