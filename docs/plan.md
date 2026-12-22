# Where this repo fits · Dónde encaja este repo

SecretGuardian is part of a series of ten small open-source tools built around a few gaps that kept showing up in 2026: safety and control for AI coding agents, tools for Spanish-speaking developers, and automation for live streams and n8n.

This repo was planned as the second tool and the first of the agent-safety group. Its hooks core (`packages/hooks-core`) is meant to be reused by two later tools in the series: a per-turn undo for agents, and a guard for packages that agents install. That is why the core is a separate npm package with no SecretGuardian-specific code in it.

El Guardián de Secretos es parte de una serie de diez herramientas pequeñas de código abierto. Fue planeado como la segunda herramienta y la primera del grupo de seguridad para agentes. Su núcleo de hooks (`packages/hooks-core`) está pensado para que lo reusen dos herramientas posteriores: un "deshacer" por turno para agentes y un guardián para los paquetes que instalan los agentes.

All tools in the series share the same conventions: MIT license, English and Spanish README, no telemetry, secret scanning in CI, tests with fixtures per agent version, and easy first contributions.
