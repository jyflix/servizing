import { describe, expect, it } from 'vitest'
import { placeHi } from './placeWords'

describe('places in Hindi', () => {
  it('says the usual places, whole and in parts', () => {
    expect(placeHi('Main gate')).toBe('मेन गेट')
    expect(placeHi('Tower B lobby')).toBe('टावर B लॉबी')
    expect(placeHi('Tower A stairs, floor 4')).toBe('टावर A सीढ़ी, मंज़िल 4')
    expect(placeHi('Clubhouse, second floor')).toBe('क्लब हाउस, दूसरी मंज़िल')
    expect(placeHi("Children's play area")).toBe('बच्चों का खेल क्षेत्र')
  })
  it('turns "behind" and "in front of" around, as Hindi does', () => {
    expect(placeHi('Behind the clubhouse')).toBe('क्लब हाउस के पीछे')
    expect(placeHi('Behind Tower D')).toBe('टावर D के पीछे')
    expect(placeHi('In front of the clubhouse')).toBe('क्लब हाउस के सामने')
    expect(placeHi('Tower B terrace')).toBe('टावर B की छत')
  })
  it('leaves alone what it does not know', () => {
    expect(placeHi('Banyan corner')).toBe('Banyan corner')
    expect(placeHi('Shift the bench')).toBe('Shift the bench')
    expect(placeHi('')).toBe('')
  })
})
