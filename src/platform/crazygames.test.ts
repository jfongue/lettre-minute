import { afterEach, describe, expect, it, vi } from 'vitest'

const PROFILE = 'lettre-minute.profile.v1'
const LOCALE = 'lettre-minute.locale.v1'
const TUTORIAL = 'lettre-minute.tutorial.v1'
const ACCOUNT = 'lettre-minute.account.v1'
const SESSION = 'sb-project-auth-token'
const HANDED_OVER = 'lettre-minute.crazygames-data.v1'
const OWNER = 'lettre-minute.crazygames-owner.v1'
const CLOUD_CACHE = 'SDK_DATA_CLOUD_CACHE_game'

type Save = Map<string, string>

/**
 * A browser of its own per start: its localStorage, the portal's Data module
 * as it stands (null: switched off) and the portal's player (null: a guest).
 */
async function start(browser: Save, module: Save | null, username: string | null = null) {
  vi.resetModules()
  // A class per start: `restoreSavedProgress` patches its prototype.
  class FakeStorage {
    get length() {
      return browser.size
    }
    key(index: number) {
      return [...browser.keys()][index] ?? null
    }
    getItem(key: string) {
      return browser.get(key) ?? null
    }
    setItem(key: string, value: string) {
      browser.set(key, value)
    }
    removeItem(key: string) {
      browser.delete(key)
    }
  }
  const localStorage = new FakeStorage()
  const handler = (save: Save) => ({
    getItem: (key: string) => save.get(key) ?? null,
    setItem: (key: string, value: string) => void save.set(key, value),
    removeItem: (key: string) => void save.delete(key),
  })
  const disabled = () => {
    throw new Error('dataModuleDisabled')
  }
  let listener: ((user: unknown) => void) | null = null
  const SDK = {
    environment: 'local',
    init: () => Promise.resolve(),
    game: {},
    ad: {},
    data: module ? handler(module) : { getItem: disabled, setItem: disabled, removeItem: disabled },
    user: {
      getUser: () => Promise.resolve(username ? { username } : null),
      addAuthListener: (added: (user: unknown) => void) => {
        listener = added
      },
    },
  }
  const reload = vi.fn()
  vi.stubGlobal('Storage', FakeStorage)
  vi.stubGlobal('localStorage', localStorage)
  vi.stubGlobal('location', { hostname: 'localhost' })
  vi.stubGlobal('document', { referrer: '' })
  vi.stubGlobal('window', { localStorage, location: { reload }, CrazyGames: { SDK } })
  const portal = await import('./crazygames')
  await portal.initCrazyGames()
  await portal.restoreSavedProgress()
  return {
    localStorage,
    reload,
    host: portal.crazyGamesHost,
    /** The portal signs the player in while the game runs: the SDK swaps its module, the page stays. */
    signIn(name: string, account: Save | null) {
      if (account) SDK.data = handler(account)
      listener?.({ username: name })
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('le lien d’invitation du portail', () => {
  it('rend le code de parrainage que la page d’invitation lui a confié', async () => {
    const { host } = await start(new Map(), null)
    expect(host.invitedBy?.()).toBeNull()
    vi.stubGlobal('location', { hostname: 'localhost', search: `?czy_invite=true&czy_invite_params=${encodeURIComponent('ref=0123456789ab')}` })
    expect(host.invitedBy?.()).toBe('0123456789ab')
    expect(host.challengeLinks?.launched()).toBeNull()
    vi.stubGlobal('location', { hostname: 'localhost', search: `?czy_invite_params=${encodeURIComponent('ref=../etc')}` })
    expect(host.invitedBy?.()).toBeNull()
  })

  it('rend encore le code d’un défi', async () => {
    const { host } = await start(new Map(), null)
    vi.stubGlobal('location', { hostname: 'localhost', search: `?czy_invite_params=${encodeURIComponent('defi=8gfw5u')}` })
    expect(host.challengeLinks?.launched()).toBe('8GFW5U')
  })
})

describe('la sauvegarde du portail', () => {
  it('confie une fois au module les parties jouées avant lui', async () => {
    const browser = new Map([[PROFILE, 'avant']])
    const module: Save = new Map()
    await start(browser, module)
    expect(module.get(PROFILE)).toBe('avant')
    expect(browser.get(HANDED_OVER)).toBe('1')
  })

  it('ne donne pas à l’invité la progression du compte qui vient de se déconnecter', async () => {
    const browser: Save = new Map()
    const account = new Map([[PROFILE, 'compte']])
    const played = await start(browser, account, 'Ana')
    played.localStorage.setItem(PROFILE, 'compte joué')
    expect(account.get(PROFILE)).toBe('compte joué')
    // La déconnexion recharge la page, et le module rend la copie de l’invité.
    const guest: Save = new Map()
    await start(browser, guest)
    expect(browser.has(PROFILE)).toBe(false)
    expect(guest.has(PROFILE)).toBe(false)
  })

  // Le testeur du portail : un navigateur neuf, déjà connecté, dont le compte
  // n'a encore aucune sauvegarde. Rien n'ayant répondu au premier lancement,
  // la copie du compte était confiée à l'invité au rechargement.
  it('ne la lui donne pas non plus quand le compte n’avait encore rien sauvegardé', async () => {
    const browser: Save = new Map()
    const account: Save = new Map()
    const played = await start(browser, account, 'Ana')
    played.localStorage.setItem(PROFILE, 'compte joué')
    played.localStorage.setItem(ACCOUNT, 'Ana')
    played.localStorage.setItem(SESSION, 'jeton')
    const guest: Save = new Map()
    await start(browser, guest)
    expect(browser.has(PROFILE)).toBe(false)
    expect(guest.has(PROFILE)).toBe(false)
    // Ni le compte gardé pour le hors-ligne, ni sa session.
    expect(browser.has(ACCOUNT)).toBe(false)
    expect(browser.has(SESSION)).toBe(false)
  })

  // Le SDK ne recharge plus la page à la connexion : il échange son module.
  // Écrire dans celui du lancement mettait la progression du compte dans la
  // sauvegarde de l'invité, qui la retrouvait en se déconnectant.
  it('écrit dans le module du compte après une connexion en cours de partie', async () => {
    const browser: Save = new Map()
    const guest = new Map([[PROFILE, 'invité']])
    const played = await start(browser, guest)
    // Un compte sans sauvegarde : le SDK lui donne celle de l'invité.
    const account = new Map(guest)
    played.signIn('Ana', account)
    played.localStorage.setItem(PROFILE, 'compte joué')
    expect(account.get(PROFILE)).toBe('compte joué')
    expect(guest.get(PROFILE)).toBe('invité')
    expect(played.reload).not.toHaveBeenCalled()
    expect(browser.get(OWNER)).toBe('Ana')
    // Déconnexion : l'invité retrouve sa propre progression, pas celle du compte.
    await start(browser, guest)
    expect(browser.get(PROFILE)).toBe('invité')
    expect(guest.get(PROFILE)).toBe('invité')
  })

  it('rend à l’invité sa progression après un compte qui avait la sienne', async () => {
    const browser: Save = new Map()
    const guest = new Map([[PROFILE, 'invité']])
    await start(browser, guest)
    const account = new Map([[PROFILE, 'compte']])
    const played = await start(browser, account, 'Ana')
    played.localStorage.setItem(PROFILE, 'compte joué')
    await start(browser, guest)
    expect(browser.get(PROFILE)).toBe('invité')
    expect(account.get(PROFILE)).toBe('compte joué')
  })

  it('relance le jeu quand le compte qui se connecte a sa propre sauvegarde', async () => {
    const browser: Save = new Map()
    const played = await start(browser, new Map([[PROFILE, 'invité']]))
    played.signIn('Ana', new Map([[PROFILE, 'compte']]))
    expect(played.reload).toHaveBeenCalledOnce()
    // Le lancement suivant trouve la progression d'un autre et fait place nette.
    expect(browser.get(OWNER)).toBe('')
    await start(browser, new Map([[PROFILE, 'compte']]), 'Ana')
    expect(browser.get(PROFILE)).toBe('compte')
    expect(browser.get(OWNER)).toBe('Ana')
  })

  it('attend l’échange du module avant de dire à qui est la progression', async () => {
    vi.useFakeTimers()
    const browser: Save = new Map()
    const guest = new Map([[PROFILE, 'invité']])
    const played = await start(browser, guest)
    played.signIn('Ana', null)
    expect(browser.get(OWNER)).toBe('')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(browser.get(OWNER)).toBe('Ana')
    expect(played.reload).not.toHaveBeenCalled()
  })

  // Les builds d'avant ont pu copier la progression d'un compte chez l'invité :
  // un navigateur qui a tenu la sauvegarde d'un compte repart de zéro, une fois.
  it('remet à zéro l’invité d’un navigateur où un compte a joué avant ce marqueur', async () => {
    const browser = new Map([
      [PROFILE, 'compte copié'],
      [HANDED_OVER, '1'],
      [CLOUD_CACHE, '{}'],
    ])
    const guest = new Map([[PROFILE, 'compte copié']])
    await start(browser, guest)
    expect(browser.has(PROFILE)).toBe(false)
    expect(guest.has(PROFILE)).toBe(false)
    const again = await start(browser, guest)
    again.localStorage.setItem(PROFILE, 'invité')
    await start(browser, guest)
    expect(browser.get(PROFILE)).toBe('invité')
  })

  it('laisse à l’appareil sa langue et sa leçon faite', async () => {
    const browser: Save = new Map()
    const account = new Map([
      [PROFILE, 'compte'],
      [LOCALE, 'fr'],
      [TUTORIAL, 'true'],
    ])
    await start(browser, account, 'Ana')
    const guest: Save = new Map()
    await start(browser, guest)
    expect(browser.get(LOCALE)).toBe('fr')
    expect(browser.get(TUTORIAL)).toBe('true')
    expect(guest.get(LOCALE)).toBe('fr')
    expect(browser.has(PROFILE)).toBe(false)
  })

  it('rend au compte qui revient sa propre copie', async () => {
    const browser = new Map([
      [PROFILE, 'invité'],
      [HANDED_OVER, '1'],
    ])
    await start(browser, new Map([[PROFILE, 'compte']]), 'Ana')
    expect(browser.get(PROFILE)).toBe('compte')
  })

  it('n’efface rien quand le module est désactivé', async () => {
    const browser = new Map([[PROFILE, 'local']])
    await start(browser, null)
    await start(browser, null)
    expect(browser.get(PROFILE)).toBe('local')
    expect(browser.has(HANDED_OVER)).toBe(false)
  })
})

/** Ends `count` runs on the host: the midgame is due after the 2nd, then every 3rd. */
function finishRuns(host: { setGameplay(on: boolean): void }, count: number): void {
  for (let i = 0; i < count; i++) {
    host.setGameplay(true)
    host.setGameplay(false)
  }
}

/** The portal with nothing but its ads, answered by `requestAd`; two runs are already over, so a midgame is due. */
async function withAds(requestAd: (type: string, callbacks: Record<string, () => void>) => unknown) {
  vi.resetModules()
  const SDK = { environment: 'local', init: () => Promise.resolve(), game: { gameplayStart() {}, gameplayStop() {} }, ad: { requestAd } }
  vi.stubGlobal('location', { hostname: 'localhost' })
  vi.stubGlobal('document', { referrer: '' })
  vi.stubGlobal('window', { location: {}, CrazyGames: { SDK } })
  const portal = await import('./crazygames')
  await portal.initCrazyGames()
  finishRuns(portal.crazyGamesHost, 2)
  return portal.crazyGamesHost
}

describe('le rythme du midgame', () => {
  const shown = (type: string, callbacks: Record<string, () => void>) => {
    callbacks.adStarted?.()
    callbacks.adFinished?.()
    return type
  }

  it('attend la deuxième partie, puis passe toutes les trois', async () => {
    const asked: string[] = []
    const host = await withAds((type, callbacks) => {
      asked.push(type)
      shown(type, callbacks)
    })
    // withAds a déjà fini deux parties : la pause est due.
    await expect(host.midgame?.(false)).resolves.toBe('shown')
    for (const [runs, due] of [[1, false], [1, false], [1, true], [2, false], [1, true]] as const) {
      finishRuns(host, runs)
      await expect(host.midgame?.(false), `après ${runs}`).resolves.toBe(due ? 'shown' : 'none')
    }
    expect(asked).toHaveLength(3)
  })

  it('ne demande rien avant la deuxième partie', async () => {
    vi.resetModules()
    const requestAd = vi.fn()
    vi.stubGlobal('location', { hostname: 'localhost' })
    vi.stubGlobal('document', { referrer: '' })
    vi.stubGlobal('window', {
      location: {},
      CrazyGames: { SDK: { environment: 'local', init: () => Promise.resolve(), game: { gameplayStart() {}, gameplayStop() {} }, ad: { requestAd } } },
    })
    const portal = await import('./crazygames')
    await portal.initCrazyGames()
    await expect(portal.crazyGamesHost.midgame?.(false)).resolves.toBe('none')
    finishRuns(portal.crazyGamesHost, 1)
    await expect(portal.crazyGamesHost.midgame?.(false)).resolves.toBe('none')
    expect(requestAd).not.toHaveBeenCalled()
  })

  it('épargne la pause après une pub récompensée, puis reprend son rythme', async () => {
    const asked: string[] = []
    const host = await withAds((type, callbacks) => {
      asked.push(type)
      shown(type, callbacks)
    })
    await expect(host.showRewarded?.()).resolves.toBe('rewarded')
    await expect(host.midgame?.(false)).resolves.toBe('none')
    finishRuns(host, 2)
    await expect(host.midgame?.(false)).resolves.toBe('none')
    finishRuns(host, 1)
    await expect(host.midgame?.(false)).resolves.toBe('shown')
    expect(asked).toEqual(['rewarded', 'midgame'])
  })

  it('redemande à la partie suivante une pause que le portail a refusée', async () => {
    let refuse = true
    const host = await withAds((_, callbacks) => {
      if (refuse) callbacks.adError?.()
      else shown('midgame', callbacks)
    })
    await expect(host.midgame?.(false)).resolves.toBe('unavailable')
    refuse = false
    await expect(host.midgame?.(false)).resolves.toBe('shown')
  })
})

describe('les pubs du portail', () => {
  it('rend la main tout de suite quand le SDK lève', async () => {
    const host = await withAds(() => {
      throw new Error('sdk error')
    })
    await expect(host.midgame?.(false)).resolves.toBe('unavailable')
    await expect(host.showRewarded?.()).resolves.toBe('unavailable')
  })

  it('rend la main tout de suite quand le SDK rejette', async () => {
    const host = await withAds(() => Promise.reject(new Error('sdk error')))
    await expect(host.midgame?.(false)).resolves.toBe('unavailable')
  })

  it('n’attend qu’un court instant une pub qui ne démarre jamais', async () => {
    vi.useFakeTimers()
    const host = await withAds(() => undefined)
    let result: string | null = null
    void host.midgame?.(false).then((answer) => (result = answer))
    await vi.advanceTimersByTimeAsync(9_000)
    expect(result).toBeNull()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(result).toBe('unavailable')
  })

  it('laisse finir une pub qui a démarré', async () => {
    vi.useFakeTimers()
    let callbacks: Record<string, () => void> = {}
    const host = await withAds((_, given) => {
      callbacks = given
      given.adStarted()
    })
    let result: string | null = null
    void host.midgame?.(false).then((answer) => (result = answer))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(result).toBeNull()
    callbacks.adFinished()
    await vi.advanceTimersByTimeAsync(0)
    expect(result).toBe('shown')
  })
})

describe('une pub de plus d’une minute', () => {
  const longAd = async () => {
    vi.useFakeTimers()
    let callbacks: Record<string, () => void> = {}
    const host = await withAds((_, given) => {
      callbacks = given
      given.adStarted()
    })
    const touches = new Set<() => void>()
    Object.assign(window, {
      addEventListener: (_: string, listener: () => void) => touches.add(listener),
      removeEventListener: (_: string, listener: () => void) => touches.delete(listener),
    })
    const covered: boolean[] = []
    host.onAdBreak((on) => covered.push(on))
    const seen = { result: null as string | null }
    void host.midgame(false).then((answer) => (seen.result = answer))
    return { seen, covered, touches, end: () => callbacks.adFinished() }
  }

  it('garde la partie suivante jusqu’à sa fin', async () => {
    const { seen, covered, touches, end } = await longAd()
    await vi.advanceTimersByTimeAsync(100_000)
    expect(seen.result).toBeNull()
    expect(covered).toEqual([false, true])
    end()
    await vi.advanceTimersByTimeAsync(0)
    expect(seen.result).toBe('shown')
    expect(touches.size).toBe(0)
  })

  it('rend la main au toucher, ou au bout de trois minutes, quand elle ne dit jamais sa fin', async () => {
    const touched = await longAd()
    await vi.advanceTimersByTimeAsync(59_000)
    expect(touched.touches.size).toBe(0)
    await vi.advanceTimersByTimeAsync(1_000)
    for (const touch of [...touched.touches]) touch()
    await vi.advanceTimersByTimeAsync(0)
    expect(touched.seen.result).toBe('unavailable')

    const silent = await longAd()
    await vi.advanceTimersByTimeAsync(180_000)
    expect(silent.seen.result).toBe('unavailable')
    expect(silent.covered).toEqual([false, true, false])
  })
})

describe('une pub qui démarre après l’abandon', () => {
  it('fige encore la partie qu’elle couvre', async () => {
    vi.useFakeTimers()
    let callbacks: Record<string, () => void> = {}
    const host = await withAds((_, given) => {
      callbacks = given
    })
    const covered: boolean[] = []
    host.onAdBreak((on) => covered.push(on))
    let result: string | null = null
    void host.midgame?.(false).then((answer) => (result = answer))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(result).toBe('unavailable')
    callbacks.adStarted()
    callbacks.adFinished()
    expect(covered).toEqual([false, true, false])
  })
})

/** The portal's banner module, answering each request with `answer`, in a 926×476 frame. */
async function withBanner(answer: () => Promise<void>) {
  vi.resetModules()
  const requestBanner = vi.fn(answer)
  const clearBanner = vi.fn()
  const SDK = { environment: 'local', init: () => Promise.resolve(), game: {}, ad: {}, banner: { requestBanner, clearBanner } }
  const box = { id: '', style: {} as Record<string, string> }
  const properties = new Map<string, string>()
  const root = {
    dataset: {} as Record<string, string>,
    style: {
      setProperty: (name: string, value: string) => void properties.set(name, value),
      removeProperty: (name: string) => void properties.delete(name),
    },
  }
  let added = false
  vi.stubGlobal('location', { hostname: 'localhost' })
  vi.stubGlobal('document', {
    referrer: '',
    documentElement: root,
    body: { appendChild: () => (added = true) },
    createElement: () => box,
    getElementById: () => (added ? box : null),
  })
  vi.stubGlobal('window', { location: {}, innerWidth: 926, innerHeight: 476, CrazyGames: { SDK } })
  const portal = await import('./crazygames')
  await portal.initCrazyGames()
  return { host: portal.crazyGamesHost, requestBanner, clearBanner, box, root, properties }
}

describe('la bannière du portail', () => {
  it('ne sort jamais pendant la partie', async () => {
    const { host, requestBanner } = await withBanner(() => Promise.resolve())
    host.setBanner('run')
    expect(requestBanner).not.toHaveBeenCalled()
  })

  it('demande un 320×50 au bilan, ne réserve sa bande qu’une fois la bannière remplie, qu’une fois la bannière remplie, et la rend à son retrait', async () => {
    const { host, requestBanner, clearBanner, box, root, properties } = await withBanner(() => Promise.resolve())
    host.setBanner('over')
    expect(requestBanner).toHaveBeenCalledWith({ id: 'portal-banner', width: 320, height: 50 })
    expect(box.style.pointerEvents).toBe('none')
    expect('portalBanner' in root.dataset).toBe(false)
    await Promise.resolve()
    expect('portalBanner' in root.dataset).toBe(true)
    expect(properties.get('--portal-banner')).toBe('56px')
    expect(box.style.pointerEvents).toBe('auto')
    host.setBanner(null)
    expect(clearBanner).toHaveBeenCalledWith('portal-banner')
    expect(box.style.display).toBe('none')
    expect('portalBanner' in root.dataset).toBe(false)
  })

  it('ne laisse pas de bande vide pour une bannière que le portail ne remplit pas', async () => {
    const { host, box, root } = await withBanner(() => Promise.reject({ code: 'unfilled' }))
    host.setBanner('over')
    await Promise.resolve()
    await Promise.resolve()
    expect('portalBanner' in root.dataset).toBe(false)
    expect(box.style.display).toBe('none')
  })

  it('ne réserve rien pour une bannière arrivée après le départ du bilan', async () => {
    let fill = () => {}
    const { host, root } = await withBanner(() => new Promise<void>((resolve) => (fill = resolve)))
    host.setBanner('over')
    host.setBanner(null)
    fill()
    await Promise.resolve()
    expect('portalBanner' in root.dataset).toBe(false)
  })
})
