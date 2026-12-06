# Primera publicación Alpha

Versiones: @nanostate/core y @nanostate/react 0.1.0-alpha.1. Licencia MIT. Solo estos dos paquetes; scanner, CLI, devtools y Studio permanecen privados.

Desde la raíz de feature/react-bridge, con Node y pnpm:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test
mkdir -p .nanostate/release
pnpm --filter @nanostate/core pack --pack-destination ../../.nanostate/release
pnpm --filter @nanostate/react pack --pack-destination ../../.nanostate/release
```

Revisar los tarballs y el package.json empaquetado. pnpm pack transforma workspace:* en la versión real del core. No usar npm pack sobre el paquete React directamente. Verificar README, LICENSE, dist/index.js, declaraciones y todos los módulos internos. No incluir secretos ni tests. Instalar ambos tarballs en un proyecto temporal independiente y comprobar imports y una operación de estado. El destino de pack es relativo al paquete; comprobar la salida de pnpm.

Con cuenta autorizada en @nanostate y 2FA:

```sh
npm whoami
npm publish .nanostate/release/nanostate-core-0.1.0-alpha.1.tgz --access public --tag alpha --dry-run
npm publish .nanostate/release/nanostate-react-0.1.0-alpha.1.tgz --access public --tag alpha --dry-run
npm publish .nanostate/release/nanostate-core-0.1.0-alpha.1.tgz --access public --tag alpha
npm view @nanostate/core@alpha version
npm publish .nanostate/release/nanostate-react-0.1.0-alpha.1.tgz --access public --tag alpha
npm view @nanostate/react@alpha version
```

No publicar React hasta verificar Core en el registro. Si una versión ya existe, detenerse y revisar; no reutilizar versiones publicadas. No compartir credenciales, tokens ni códigos OTP. Verificar instalación externa después de publicar. No considerar publicada la alpha hasta confirmar ambas versiones en npm.
