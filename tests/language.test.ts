// Which language a description is in: enough to translate a foreign one on import, and never an Indonesian one.
import { describe, expect, it } from 'vitest'
import { normalizeBrand } from '../shared/brand'
import { detectLanguage, needsTranslation } from '../shared/copy/language'

describe('the language of a description', () => {
  it('reads other scripts', () => {
    expect(detectLanguage('青島は「猫の島」と呼ばれ、住民はわずか3人になりました。').code).toBe('ja')
    expect(detectLanguage('这只猫每天早上都在港口等渔船回来，村民们都很喜欢它。').code).toBe('zh')
    expect(detectLanguage('이 고양이는 매일 아침 항구에서 어부들을 기다립니다.').code).toBe('ko')
    expect(detectLanguage('แมวตัวนี้รอชาวประมงที่ท่าเรือทุกเช้า').code).toBe('th')
    expect(detectLanguage('Этот кот каждое утро ждёт рыбаков в порту.').code).toBe('ru')
  })

  it('tells Latin languages apart by their small words', () => {
    expect(detectLanguage('This cat waits for the fishermen at the harbour every morning, and the villagers love him.').code).toBe('en')
    expect(detectLanguage('Kucing ini menunggu nelayan di pelabuhan setiap pagi, dan warga desa sangat menyayanginya.').code).toBe('id')
    expect(detectLanguage('Este gato espera a los pescadores en el puerto todas las mañanas y los vecinos lo quieren mucho.').code).toBe('es')
    expect(detectLanguage('Ce chat attend les pêcheurs au port chaque matin et les habitants de le village l\'adorent.').code).toBe('fr')
    expect(detectLanguage('Diese Katze wartet jeden Morgen am Hafen auf die Fischer und die Dorfbewohner lieben sie.').code).toBe('de')
  })

  it('leaves out hashtags, links and names, and says nothing about too little text', () => {
    expect(detectLanguage('#cat #kucing #catlover https://facebook.com/x @neotivee 😍').code).toBe('und')
    expect(detectLanguage('So cute 😍').code).toBe('und')
    // Indonesian with a few English words stays Indonesian
    expect(detectLanguage('Kucing ini sangat cute dan the best, bikin hari jadi happy banget.').code).toBe('id')
  })

  it('asks for a translation only away from the page\'s language', () => {
    expect(needsTranslation('The cat island in Japan now has only three human residents left.', 'id')?.name).toBe('Inggris')
    expect(needsTranslation('Pulau kucing di Jepang kini cuma punya tiga penduduk manusia.', 'id')).toBeNull()
    expect(needsTranslation('Pulau kucing di Jepang kini cuma punya tiga penduduk manusia yang tinggal di sana.', 'en')?.code).toBe('id')
    expect(needsTranslation('#kucing', 'id')).toBeNull()
  })

  it('is on by default, and can be switched off', () => {
    expect(normalizeBrand({}).autoTranslate).toBe(true)
    expect(normalizeBrand({ autoTranslate: false }).autoTranslate).toBe(false)
  })
})
