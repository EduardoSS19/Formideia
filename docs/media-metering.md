# Medição de mídia por cliente

O registro privado reserva bytes de todo o conjunto antes de escrever, com
bloqueio da conta para evitar exceder a cota por uploads concorrentes. Cada
objeto é verificado por tamanho e SHA-256 após gravar. Falhas reservam o
conjunto inteiro até conciliação; não são apresentados como bytes confirmados.
A gestão separa originais, versões, outros objetos privados e reservas.
O registro usa namespaces gerados pelo servidor; não aceita chaves do cliente.
Não há upload HTTP, exposição de originais, CDN ou migração neste PR.

## Próximo contrato de medição

- Tráfego de entrega: contar bytes de respostas efetivamente entregues e
  requisições por site na camada CDN/Worker, inclusive cache hits; separar
  público, administrativo e preview. Atribuir site pela chave/registro
  validado, nunca por ID ou hostname arbitrário do visitante.
- Contabilizar leituras/escritas R2 separadamente das entregas. As verificações
  de integridade também geram leituras; contabilizar cópias públicas e backups
  como armazenamento adicional.
- Agregar por dia UTC/site e conta, com eventos ou lotes idempotentes e
  indicação de cobertura e atraso. Não estimar tráfego real via GA4.
  Não registrar IP, cookies ou URLs assinadas para medição de bytes.
- Definir tratamento de HEAD, 304, range e respostas interrompidas; quando
  bytes realmente entregues não forem observáveis, marcar estimativa.
- Testar isolamento, concorrência, retries, cache hit/miss e reconciliação
  com métricas do provedor antes de expor valores como reais.
- Acesso administrativo restrito a operador; cliente vê apenas sua conta.
- Validar preço e capacidade de Workers/analytics antes da arquitetura final;
  não impor cobrança por tráfego nem ativar publicação nesta etapa.
