import './CmsAnalytics.css'

function formatNumber(value) {
  return new Intl.NumberFormat('pt-BR').format(Number(value) || 0)
}

function Metric({ label, value, detail }) {
  return (
    <article className="cms-analytics-metric">
      <span>{label}</span>
      <strong>{value == null ? '—' : formatNumber(value)}</strong>
      <small>{detail}</small>
    </article>
  )
}

export function CmsAnalytics({ data, compact = false, onRetry }) {
  const historical = data?.historical
  const topArtworks = historical?.top_artworks || []
  const countries = historical?.countries || []
  const sources = historical?.sources || []
  return (
    <section className={'cms-analytics' + (compact ? ' compact' : '')} aria-labelledby="cms-analytics-title">
      <div className="cms-analytics-heading">
        <div>
          <p className="cms-eyebrow">DESEMPENHO DO PORTFÓLIO</p>
          <h2 id="cms-analytics-title">Seu público, em números<span>.</span></h2>
          <p>Entenda como as pessoas chegam e exploram seu trabalho.</p>
        </div>
        {data?.realtime?.status === 'ok' && <span className="cms-analytics-live"><i /> AO VIVO</span>}
      </div>
      {!data ? (
        <p className="cms-analytics-state" role="status">Carregando dados de acesso…</p>
      ) : data.status === 'not_configured' ? (
        <p className="cms-analytics-state">As estatísticas ainda não foram configuradas. Entre em contato com a equipe da plataforma se precisar de ajuda.</p>
      ) : data.status !== 'ok' ? (
        <div className="cms-analytics-state" role="status">Não foi possível consultar as estatísticas agora. Seu acervo continua disponível. {onRetry&&<button type="button" onClick={onRetry}>Tentar novamente</button>}</div>
      ) : (
        <>
          <div className="cms-analytics-grid">
            {data.realtime?.status!=='not_scoped'&&<Metric label="Pessoas agora" value={data.realtime?.status === 'ok' ? data.realtime.active_users : null} detail="Ativas nos últimos 30 minutos" />}
            <Metric label="Público" value={data.historical?.metrics?.active_users} detail="Usuários · últimos 28 dias" />
            <Metric label="Visitas" value={data.historical?.metrics?.sessions} detail="Sessões · últimos 28 dias" />
            <Metric label="Visualizações" value={data.historical?.metrics?.page_views} detail="Páginas · últimos 28 dias" />
            <Metric label="Obras abertas" value={data.historical?.metrics?.artwork_clicks} detail="Cliques em obras · últimos 28 dias" />
            {data.scope&&<><Metric label="Engajamento médio" value={historical?.metrics?.average_engagement_seconds} detail="Segundos em primeiro plano por sessão"/><Metric label="Taxa de engajamento" value={historical?.metrics?.engagement_rate} detail="% de sessões engajadas"/></> }
          </div>
          {data.scope&&<p className="cms-analytics-footnote">Domínios medidos: {data.scope.hostnames.join(", ")}. Usuários ao vivo indisponíveis sem identificação exclusiva do fluxo.</p>}
          {data.historical?.status === 'ok' && (
            <p className="cms-analytics-footnote">O site registrou {formatNumber(data.historical.metrics.events)} eventos no período. Os relatórios são atualizados automaticamente.</p>
          )}
          {data.historical?.status === 'no_data' && (
            <p className="cms-analytics-footnote">O GA4 ainda está processando os primeiros relatórios históricos.</p>
          )}
          {!compact && historical?.status === 'ok' && (
            <div className="cms-analytics-breakdown">
              <section><h3>Obras mais abertas</h3>
                {topArtworks.length ? topArtworks.map(item => <div className="cms-analytics-row" key={item.name}><span>{item.name}</span><strong>{formatNumber(item.clicks)}</strong></div>) : <p className="cms-analytics-footnote">{historical.artwork_dimension_status === 'not_registered' ? 'O ranking por obra ainda precisa ser habilitado pela equipe da plataforma.' : 'Ainda não há cliques de obras no período.'}</p>}
              </section>
              <section><h3>Origem dos acessos</h3>
                {sources.length ? sources.map(item => <div className="cms-analytics-row" key={item.name}><span>{item.name}</span><strong>{formatNumber(item.sessions)} visitas</strong></div>) : <p className="cms-analytics-footnote">Sem dados de origem neste período.</p>}
              </section>
              <section><h3>Localização do público</h3>
                {countries.length ? countries.map(item => <div className="cms-analytics-row" key={item.name}><span>{item.name}</span><strong>{formatNumber(item.users)} pessoas</strong></div>) : <p className="cms-analytics-footnote">Sem dados geográficos neste período.</p>}
              </section>
            </div>
          )}
        </>
      )}
    </section>
  )
}
