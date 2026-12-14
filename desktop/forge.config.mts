import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { PublisherGitHub } from '@electron-forge/publisher-github';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { AutoUnpackNativesPlugin } from '@electron-forge/plugin-auto-unpack-natives';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';

const certificateFile = process.env.WINDOWS_CERTIFICATE_FILE;
const certificatePassword = process.env.WINDOWS_CERTIFICATE_PASSWORD;

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    name: 'RxSync',
    executableName: 'RxSync',
    icon: './assets/icon',
    extraResource: ['./assets/icon.png'],
    // What Windows shows in the file's Properties and in Task Manager (looks trustworthy, not "Electron").
    appCopyright: `© ${new Date().getFullYear()} RxSync`,
    win32metadata: {
      CompanyName: 'RxSync',
      FileDescription: 'RxSync — Pharmacy billing & stock',
      ProductName: 'RxSync',
      InternalName: 'RxSync',
      OriginalFilename: 'RxSync.exe',
    },
    ignore: (file: string) => {
      if (!file) return false;
      if (file === '/package.json') return false;
      if (file.startsWith('/.vite')) return false;
      if (
        file === '/node_modules' ||
        file === '/node_modules/better-sqlite3' ||
        file.startsWith('/node_modules/better-sqlite3/')
      ) {
        return false;
      }
      return true;
    },
  },
  rebuildConfig: {
    onlyModules: [],
  },
  makers: [
    new MakerSquirrel({
      name: 'RxSync',
      setupExe: 'RxSyncSetup.exe',
      setupIcon: './assets/icon.ico',
      // Branded install screen instead of Squirrel's green placeholder animation.
      loadingGif: './assets/installing.gif',
      title: 'RxSync',
      authors: 'RxSync',
      owners: 'RxSync',
      description:
        'RxSync — Pharmacy billing & stock, works even without internet',
      // Icon shown in Windows "Installed apps" / "Add or remove programs".
      iconUrl: 'https://rxsync.vercel.app/favicon.ico',
      // No extra MSI; one installer only.
      noMsi: true,
      ...(certificateFile && certificatePassword
        ? { certificateFile, certificatePassword }
        : {}),
    }),
  ],
  publishers: [
    new PublisherGitHub({
      repository: {
        owner: 'sonnarsuraj',
        name: 'RxSync',
      },
      // Published (not draft) so installed apps update and the website's download link
      // (latest release) picks it up. Tag "v1.1.N" = what update.electronjs.org expects.
      draft: false,
      prerelease: false,
      tagPrefix: 'v',
      generateReleaseNotes: true,
    }),
  ],
  plugins: [
    new VitePlugin({
      build: [
        {
          entry: 'src/main/index.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          entry: 'src/preload/index.ts',
          config: 'vite.preload.config.mts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.mts',
        },
      ],
    }),
    new AutoUnpackNativesPlugin({}),
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
