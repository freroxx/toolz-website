import { describe, expect, it } from 'vitest';
import { normaliseSkin, registerIconPresets } from '@/lib/skins';

const base = {
  id: 'test-skin',
  name: 'Test Skin',
  themeMode: 'DARK',
  primary: 0xffff8a3d,
  secondary: 0xffc81e5b,
  iconPresetId: 'custom',
  iconShape: 'CIRCLE',
};

describe('normaliseSkin icon palette', () => {
  it('derives an icon from the skin colours when the preset is unknown', () => {
    const skin = normaliseSkin({ ...base, iconPresetId: 'a-preset-added-later' }, 'community');
    expect(skin).not.toBeNull();
    expect(skin?.icon.bodyStart).toBe('#ff8a3d');
    expect(skin?.icon.rim).toBe('#c81e5b');
    expect(skin?.shape).toBe('CIRCLE');
  });

  it('keeps custom overrides while deriving the missing stops', () => {
    const skin = normaliseSkin(
      { ...base, iconPresetId: 'custom', iconBg: 0xff123456, iconFg: 0xffffffff },
      'community'
    );
    expect(skin?.icon.bodyStart).toBe('#123456');
    expect(skin?.icon.bodyEnd).toBe('#c81e5b');
    expect(skin?.icon.disc).toBe('#ffffff');
    expect(skin?.icon.rim).toBe('#c81e5b');
  });

  // Semantics changed with the manifest preset import: a skin whose wire
  // accents are null (every live community skin) now fills from the preset's
  // tuned light/dark pair, and `liquid-glass` joined the seeded presets.
  it('resolves the liquid-glass preset palette', () => {
    const skin = normaliseSkin({ ...base, iconPresetId: 'liquid-glass' }, 'community');
    expect(skin?.icon).toEqual({
      rim: '#DFBCFF',
      bodyStart: '#8534CE',
      bodyEnd: '#120A22',
      disc: '#FFFFFF',
    });
  });

  it('fills tuned accents when the wire colours are null', () => {
    registerIconPresets([{
      id: 'tuned-test', name: 'Tuned Test', tag: 'Vivid',
      rim: '#111111', bodyStart: '#222222', bodyEnd: '#333333', disc: '#FFFFFF',
      themePrimaryLight: '#444444', themePrimaryDark: '#555555',
      themeSecondaryLight: '#666666', themeSecondaryDark: '#777777',
    }]);
    const skin = normaliseSkin(
      { ...base, primary: null, secondary: null, iconPresetId: 'tuned-test' },
      'community'
    );
    expect(skin?.primary).toBeNull();
    expect(skin?.primaryLight).toBe('#444444');
    expect(skin?.primaryDark).toBe('#555555');
    expect(skin?.secondaryLight).toBe('#666666');
    expect(skin?.secondaryDark).toBe('#777777');
    expect(skin?.presetTag).toBe('Vivid');
  });

  it('keeps wire colours null when the skin opts out of preset tuning', () => {
    const skin = normaliseSkin(
      { ...base, primary: null, secondary: null, iconPresetId: 'tuned-test', iconAdaptTheme: false },
      'community'
    );
    expect(skin?.primaryLight).toBeNull();
    expect(skin?.primaryDark).toBeNull();
  });

  it('still resolves a shipped preset by name', () => {
    const skin = normaliseSkin({ ...base, iconPresetId: 'lagoon' }, 'community');
    expect(skin?.icon).toEqual({
      rim: '#4CB3AE',
      bodyStart: '#00393F',
      bodyEnd: '#002925',
      disc: '#74DFD5',
    });
  });
});
