import {RevenueForecast as ForecastChart} from './ReportsCharts';
export const RevenueForecast=({forecast}:{forecast:number[]})=>
    <div className="glass-card p-6 rounded-[var(--radius-panel)]">
        <h3 className="text-section-title font-bold text-foreground">Previsão ponderada</h3>
        <p className="text-body-ui text-muted-foreground">Valor das oportunidades abertas por probabilidade e mês previsto, sem cenários inventados.</p>
        <ForecastChart forecast={forecast}/>
    </div>;
