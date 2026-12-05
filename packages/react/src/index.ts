'use client';

import {
  createContext, createElement, useContext, useEffect, useRef, useState,
  useSyncExternalStore
} from 'react';
import type { ComponentType, ReactNode } from 'react';
import type { GovernorInstance, StatePort } from '@nanostate/core';

export type GovernorFactory<S extends object> = {
  readonly instantiate: () => GovernorInstance<S>;
};

// React observa exclusivamente los valores publicados por el core.
export const useNanoState = <T>(port: StatePort<T>): T =>
  useSyncExternalStore(port.subscribe, port.getSnapshot, port.getServerSnapshot);

// Cada llamada define un contexto tipado e independiente.
// Cada montaje del Provider crea su propia instancia.
export const createGovernor = <S extends object>(factory: GovernorFactory<S>) => {
  const Context = createContext<Readonly<S> | null>(null);

  const Provider = ({ children }: { children?: ReactNode }) => {
    const [instance] = useState(() => factory.instantiate());
    const lifecycle = useRef(0);

    useEffect(() => {
      const generation = ++lifecycle.current;

      return () => {
        // Strict Mode repite setup/cleanup sin destruir el componente.
        // Diferir la eliminación permite distinguir ese replay del desmontaje.
        queueMicrotask(() => {
          if (lifecycle.current === generation) instance.dispose();
        });
      };
    }, [instance]);

    return createElement(Context.Provider, { value: instance.states }, children);
  };

  const useGovernor = (): Readonly<S> => {
    const states = useContext(Context);
    if (states === null) throw new Error('Governor Provider is missing');
    return states;
  };

  const withGovernor = <P extends object>(Component: ComponentType<P>) => {
    const Wrapped = (props: P) =>
      createElement(Provider, null, createElement(Component, props));
    Wrapped.displayName = 'withGovernor(' + (Component.displayName ?? Component.name ?? 'Component') + ')';
    return Wrapped;
  };

  return Object.freeze({ Provider, useGovernor, withGovernor });
};
