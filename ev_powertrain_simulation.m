function R = ev_powertrain_simulation(P, cycleFile, outDir)
%EV_RUN Schema-v2 forward EV powertrain simulation.
% CSV columns: time_s, speed_kmh, optional grade_deg, auxPower_W,
% lateralLossInput_W, curvature_1pm. Curvature enables an approximate linear
% bicycle model and tire-slip loss estimate. Outputs are estimates, not measurements.
% Parameters marked ASSUMPTION must be supplied/verified by the project team.

if nargin < 1 || isempty(P), error('Pass a parameter struct P. See required fields below.'); end
if nargin < 2 || isempty(cycleFile), cycleFile = ''; end
if nargin < 3 || isempty(outDir), outDir = fullfile(pwd,'ev_powertrain_results'); end

% Required parameters. This helper supplies visible placeholders, never silently
% substitutes a plausible value for the new parameters requested by the user.
required = {'mass_kg','Cd','Crr','rho_air','frontalArea_m2','wheelRadius_m', ...
 'finalDriveRatio','eta_finalDrive','eta_motor','eta_inverter','maxMotorTorque_Nm', ...
 'maxMotorPower_W','maxMotorSpeed_rpm','maxBrakeForce_N','regenRecoveryFactor', ...
 'regenMaxPower_W','regenMinSpeed_mps','rotationalInertiaFactor','batteryCapacity_kWh', ...
 'initialSOC','auxPower_W','g'};
for q=1:numel(required)
    f=required{q};
    if ~isfield(P,f), error('Missing P.%s. Set it explicitly before running.',f); end
    if ~isscalar(P.(f)) || ~isfinite(P.(f)), error('P.%s must be a finite scalar. Replace its ASSUMPTION placeholder.',f); end
end
if P.mass_kg<=0 || P.batteryCapacity_kWh<=0 || P.wheelRadius_m<=0 || P.finalDriveRatio<=0
    error('Mass, battery capacity, wheel radius, and final-drive ratio must be positive.');
end
if P.rotationalInertiaFactor<1, error('P.rotationalInertiaFactor must be >= 1.'); end
if P.initialSOC<0 || P.initialSOC>1, error('P.initialSOC must be a fraction from 0 to 1.'); end
if P.regenRecoveryFactor<0 || P.regenRecoveryFactor>1, error('P.regenRecoveryFactor must be in [0,1] and is an ASSUMED brake-force share.'); end
if P.regenMaxPower_W<0 || P.regenMinSpeed_mps<0 || P.auxPower_W<=0
    error('regenMaxPower_W and regenMinSpeed_mps must be nonnegative; auxPower_W must be >0.');
end
if ~isfield(P,'useMotorEfficiencyMap'), P.useMotorEfficiencyMap=false; end
if ~isfield(P,'motorEfficiencyMapFile'), P.motorEfficiencyMapFile='motor_efficiency_map.csv'; end
if ~isfield(P,'parameterSources'), P.parameterSources=struct(); end
for q=1:numel(required)
    f=required{q};
    if ~isfield(P.parameterSources,f), P.parameterSources.(f)='assumed'; end
end

% Optional motor efficiency map: CSV [rpm, torque_Nm, efficiency_fraction_or_percent].
etaMap=[];
if P.useMotorEfficiencyMap
    if ~isfile(P.motorEfficiencyMapFile), error('Motor map not found: %s',P.motorEfficiencyMapFile); end
    mm=readmatrix(P.motorEfficiencyMapFile);
    mm=mm(all(isfinite(mm(:,1:3)),2),1:3);
    if size(mm,1)<3, error('Motor map needs at least three numeric rows.'); end
    if max(mm(:,3))>1.5, mm(:,3)=mm(:,3)/100; end
    etaMap=scatteredInterpolant(mm(:,1),mm(:,2),min(.99,max(.5,mm(:,3))),'linear','nearest');
end

% Load provided cycle. Without a cycle, use a labeled illustrative profile.
if ~isempty(cycleFile) && isfile(cycleFile)
    raw=readmatrix(cycleFile);
    if size(raw,2)<2, error('Cycle CSV must have time_s and speed_kmh columns.'); end
    raw=raw(all(isfinite(raw(:,1:2)),2),:);
    if size(raw,1)<2, error('Cycle CSV needs at least two numeric time/speed rows.'); end
    ti=raw(:,1); vi=raw(:,2)/3.6;
    gi=zeros(size(ti)); ai=P.auxPower_W*ones(size(ti)); li=zeros(size(ti)); ki=zeros(size(ti));
    if size(raw,2)>=3, gi=raw(:,3); end
    if size(raw,2)>=4, ai=raw(:,4); end
    if size(raw,2)>=5, li=raw(:,5); end
    if size(raw,2)>=6, ki=raw(:,6); end
    gi(~isfinite(gi))=0; ai(~isfinite(ai))=0; li(~isfinite(li))=0;
    ki(~isfinite(ki))=0;
    cycleLabel=string(cycleFile); dataSource='MATLAB cycle CSV';
else
    ti=(0:180)'; vi=zeros(size(ti));
    for j=1:numel(ti)
        s=ti(j);
        if s<20, vi(j)=1.5*s/3.6;
        elseif s<50, vi(j)=30/3.6;
        elseif s<70, vi(j)=(30-1.5*(s-50))/3.6;
        elseif s<100, vi(j)=0;
        elseif s<125, vi(j)=1.6*(s-100)/3.6;
        elseif s<155, vi(j)=40/3.6;
        else, vi(j)=max(0,40-1.6*(s-155))/3.6; end
    end
    gi=zeros(size(ti)); ai=P.auxPower_W*ones(size(ti)); li=zeros(size(ti)); ki=zeros(size(ti));
    cycleLabel="Illustrative demonstration cycle (not NEDC/WLTP)"; dataSource='synthetic illustrative cycle';
    warning('ev_powertrain_simulation:DemoCycle','No cycle file supplied; using illustrative demo cycle.');
end
[ti,ix]=sort(ti(:)); vi=vi(ix); gi=gi(ix); ai=ai(ix); li=li(ix); ki=ki(ix);
[ti,iu]=unique(ti,'stable'); vi=vi(iu); gi=gi(iu); ai=ai(iu); li=li(iu); ki=ki(iu);
if numel(ti)<2 || ti(1)<0 || any(diff(ti)<=0), error('Cycle time must be increasing and nonnegative.'); end
dt=median(diff(ti)); t=(ti(1):dt:ti(end))';
vRef=interp1(ti,vi,t,'linear'); grade=interp1(ti,gi,t,'linear');
aux=interp1(ti,ai,t,'linear'); latLoss=interp1(ti,li,t,'linear');
curvature=interp1(ti,ki,t,'linear'); hasCurvature=any(abs(curvature)>1e-10);
if hasCurvature
    req={'cgToFrontAxle_m','cgToRearAxle_m','corneringStiffnessFront_Nprad','corneringStiffnessRear_Nprad'};
    for q=1:numel(req)
        f=req{q};
        if ~isfield(P,f) || ~isscalar(P.(f)) || ~isfinite(P.(f)) || P.(f)<=0
            error('Curvature found in cycle. Set positive P.%s using vehicle/tire data.',f);
        end
    end
end
N=numel(t); mEff=P.mass_kg*P.rotationalInertiaFactor;

% Allocate output signals.
v=zeros(N,1); accel=zeros(N,1); aCmdLog=zeros(N,1); torqueLimitLog=zeros(N,1);
Froll=zeros(N,1); Fdrag=zeros(N,1); Fgrade=zeros(N,1); Fdrive=zeros(N,1); Fbrake=zeros(N,1);
Fregen=zeros(N,1); Ffriction=zeros(N,1); Ftractive=zeros(N,1);
motorRPM=zeros(N,1); Tmotor=zeros(N,1); etaMotor=P.eta_motor*ones(N,1);
Pwheel=zeros(N,1); Pmotor=zeros(N,1); PregenWheel=zeros(N,1); PfrictionWheel=zeros(N,1);
PtractionBattery=zeros(N,1); Paux=zeros(N,1); Plat=zeros(N,1); Pbattery=zeros(N,1);
yawRate=zeros(N,1); lateralAccel=zeros(N,1); FyFront=zeros(N,1); FyRear=zeros(N,1); PlatTire=zeros(N,1);
Proll=zeros(N,1); Paero=zeros(N,1); Pgrade=zeros(N,1); Pinertia=zeros(N,1);

% Driver/controller assumptions; may be overridden in P.
Kp=getp(P,'Kp',0.8); Ki=getp(P,'Ki',0.025); Kd=getp(P,'Kd',0.05);
maxAccel=getp(P,'maxAccelCmd_mps2',1.8); maxDecel=getp(P,'maxDecelCmd_mps2',-2.5);
intErr=0; prevErr=vRef(1)-v(1);

for k=1:N-1
    err=vRef(k)-v(k); intErr=intErr+err*dt;
    derr=(err-prevErr)/dt; prevErr=err;
    aRaw=Kp*err+Ki*intErr+Kd*derr;
    aCmd=min(max(aRaw,maxDecel),maxAccel);
    if aRaw~=aCmd, intErr=intErr-err*dt; end
    aCmdLog(k)=aCmd;

    direction=sign(v(k)); if direction==0, direction=1; end
    Froll(k)=P.mass_kg*P.g*P.Crr*cos(grade(k))*direction;
    Fdrag(k)=0.5*P.rho_air*P.Cd*P.frontalArea_m2*v(k)*abs(v(k));
    Fgrade(k)=P.mass_kg*P.g*sin(grade(k));
    Fres=Froll(k)+Fdrag(k)+Fgrade(k);
    motorOmega=max(v(k)/P.wheelRadius_m,0)*P.finalDriveRatio;
    motorRPM(k)=motorOmega*60/(2*pi);
    torqueLimit=P.maxMotorTorque_Nm;
    if motorRPM(k)>=P.maxMotorSpeed_rpm, torqueLimit=0;
    elseif motorOmega>1, torqueLimit=min(torqueLimit,P.maxMotorPower_W/motorOmega); end
    torqueLimitLog(k)=torqueLimit;
    maxDriveForce=torqueLimit*P.finalDriveRatio*P.eta_finalDrive/P.wheelRadius_m;
    Frequest=mEff*aCmd+Fres;
    if Frequest>=0
        Fdrive(k)=min(Frequest,maxDriveForce);
    else
        Fbrake(k)=-min(-Frequest,P.maxBrakeForce_N);
    end
    Ftractive(k)=Fdrive(k)+Fbrake(k);
    accel(k)=(Ftractive(k)-Fres)/mEff;
    v(k+1)=max(0,v(k)+accel(k)*dt);
    Pinertia(k)=mEff*accel(k)*v(k);
    Proll(k)=Froll(k)*v(k); Paero(k)=Fdrag(k)*v(k); Pgrade(k)=Fgrade(k)*v(k);

    % Linear bicycle approximation: cycle curvature -> yaw/lateral acceleration.
    % Lateral tire slip power is an estimate using small-angle linear tire stiffness.
    yawRate(k)=v(k)*curvature(k);
    lateralAccel(k)=v(k)*yawRate(k);
    if hasCurvature
        L=P.cgToFrontAxle_m+P.cgToRearAxle_m;
        FyFront(k)=P.mass_kg*lateralAccel(k)*P.cgToRearAxle_m/L;
        FyRear(k)=P.mass_kg*lateralAccel(k)*P.cgToFrontAxle_m/L;
        PlatTire(k)=v(k)*(FyFront(k)^2/P.corneringStiffnessFront_Nprad + FyRear(k)^2/P.corneringStiffnessRear_Nprad);
    end

    if Fdrive(k)>0
        Tmotor(k)=Fdrive(k)*P.wheelRadius_m/(P.finalDriveRatio*P.eta_finalDrive);
        Pmotor(k)=Tmotor(k)*motorOmega; Pwheel(k)=Fdrive(k)*v(k);
        if P.useMotorEfficiencyMap, etaMotor(k)=etaMap(motorRPM(k),abs(Tmotor(k))); end
        PtractionBattery(k)=Pmotor(k)/max(etaMotor(k)*P.eta_inverter,eps);
    elseif Fbrake(k)<0
        % Regen is a force share, then limited by torque, shaft-power, and speed.
        fReg=P.regenRecoveryFactor*Fbrake(k);
        fTorque=torqueLimit*P.finalDriveRatio/(P.wheelRadius_m)*P.eta_finalDrive;
        fReg=max(fReg,-fTorque);
        if motorOmega>0, fPower=P.regenMaxPower_W/motorOmega*P.finalDriveRatio/P.wheelRadius_m*P.eta_finalDrive; else, fPower=0; end
        fReg=max(fReg,-fPower);
        if v(k)<P.regenMinSpeed_mps, fReg=0; end
        Fregen(k)=fReg; Ffriction(k)=Fbrake(k)-Fregen(k);
        PregenWheel(k)=Fregen(k)*v(k); PfrictionWheel(k)=Ffriction(k)*v(k);
        Tmotor(k)=Fregen(k)*P.wheelRadius_m*P.eta_finalDrive/P.finalDriveRatio;
        Pmotor(k)=Tmotor(k)*motorOmega; Pwheel(k)=Fbrake(k)*v(k);
        if P.useMotorEfficiencyMap, etaMotor(k)=etaMap(motorRPM(k),abs(Tmotor(k))); end
        PtractionBattery(k)=Pmotor(k)*etaMotor(k)*P.eta_inverter;
    else
        Ffriction(k)=Fbrake(k); PfrictionWheel(k)=Fbrake(k)*v(k);
    end
    Paux(k)=max(0,aux(k)); Plat(k)=max(0,latLoss(k))+PlatTire(k);
    Pbattery(k)=PtractionBattery(k)+Paux(k)+Plat(k);
end

% Copy last sample for time-series continuity, then calculate SOC consistently
% with the same trapezoidal integration used for reported energy.
accel(end)=accel(end-1); aCmdLog(end)=aCmdLog(end-1); torqueLimitLog(end)=torqueLimitLog(end-1);
Froll(end)=Froll(end-1); Fdrag(end)=Fdrag(end-1); Fgrade(end)=Fgrade(end-1);
Fdrive(end)=Fdrive(end-1); Fbrake(end)=Fbrake(end-1); Fregen(end)=Fregen(end-1);
Ffriction(end)=Ffriction(end-1); Ftractive(end)=Ftractive(end-1);
motorRPM(end)=motorRPM(end-1); Tmotor(end)=Tmotor(end-1); etaMotor(end)=etaMotor(end-1);
Pwheel(end)=Pwheel(end-1); Pmotor(end)=Pmotor(end-1); PregenWheel(end)=PregenWheel(end-1);
PfrictionWheel(end)=PfrictionWheel(end-1); PtractionBattery(end)=PtractionBattery(end-1);
Paux(end)=Paux(end-1); Plat(end)=Plat(end-1); Pbattery(end)=Pbattery(end-1);
yawRate(end)=yawRate(end-1); lateralAccel(end)=lateralAccel(end-1); FyFront(end)=FyFront(end-1); FyRear(end)=FyRear(end-1); PlatTire(end)=PlatTire(end-1);
Proll(end)=Proll(end-1); Paero(end)=Paero(end-1); Pgrade(end)=Pgrade(end-1); Pinertia(end)=Pinertia(end-1);
SOCraw=P.initialSOC-cumtrapz(t,Pbattery)/3.6e6/P.batteryCapacity_kWh;
socClipped=any(SOCraw>1 | SOCraw<0);
if socClipped, warning('ev_run:SOCClipped','SOC left [0,1]; energy beyond the battery limit is not stored.'); end
SOC=min(1,max(0,SOCraw));

% Summary and per-run outputs.
distance_km=trapz(t,v)/1000; netEnergy_kWh=trapz(t,Pbattery)/3.6e6;
consumption=netEnergy_kWh/distance_km*100;
rangeEstimate=(P.initialSOC*P.batteryCapacity_kWh)/(consumption/100);
if ~exist(outDir,'dir'), mkdir(outDir); end
results=table(t,3.6*vRef,3.6*v,grade*180/pi,accel,aCmdLog,Froll,Fdrag,Fgrade,Fdrive,Fbrake,Fregen,Ffriction,torqueLimitLog,Pinertia,motorRPM,Tmotor,etaMotor,Pwheel,Pmotor,PregenWheel,PfrictionWheel,PtractionBattery,Paux,latLoss,curvature,yawRate,lateralAccel,FyFront,FyRear,PlatTire,Plat,Pbattery,SOC, ...
 'VariableNames',{'time_s','targetSpeed_kmh','vehicleSpeed_kmh','grade_deg','acceleration_mps2','commandedAccel_mps2','rollingForce_N','aeroForce_N','gradeForce_N','driveForce_N','brakeForce_N','regenForceApplied_N','frictionBrakeForce_N','torqueLimit_Nm','inertiaPower_W','motorSpeed_rpm','motorTorque_Nm','motorEfficiency','wheelPower_W','motorPower_W','regenWheelPower_W','frictionWheelPower_W','tractionBatteryPower_W','auxPower_W','lateralLossInput_W','curvature_1pm','yawRate_radps','lateralAccel_mps2','frontLateralForce_N','rearLateralForce_N','lateralTireLoss_W','totalLateralLoss_W','batteryPower_W','SOC_fraction'});
writetable(results,fullfile(outDir,'EV_model_output.csv'));
ledgerCategory={'Rolling resistance';'Aerodynamic drag';'Positive grade work';'Positive acceleration work';'Auxiliary load';'External lateral-loss input';'Estimated lateral tire-slip loss';'Recovered regenerative energy';'Net battery energy'};
ledger_kWh=[trapz(t,max(Proll,0));trapz(t,max(Paero,0));trapz(t,max(Pgrade,0));trapz(t,max(Pinertia,0));trapz(t,Paux);trapz(t,max(latLoss,0));trapz(t,PlatTire);-trapz(t,min(PtractionBattery,0));netEnergy_kWh]/3.6e6;
writetable(table(ledgerCategory,ledger_kWh,'VariableNames',{'category','energy_kWh'}),fullfile(outDir,'EV_energy_ledger.csv'));
% Retain top samples, explicitly not merged events.
nd=min(10,N); [~,id]=sort(Pbattery,'descend'); id=id(1:nd);
events=table(repmat({'High battery demand sample'},nd,1),t(id),3.6*v(id),accel(id),grade(id)*180/pi,Pbattery(id),SOC(id),'VariableNames',{'sampleType','time_s','speed_kmh','acceleration_mps2','grade_deg','batteryPower_W','SOC_fraction'});
ri=find(PtractionBattery<0); if ~isempty(ri), [~,ir]=sort(PtractionBattery(ri),'ascend'); ri=ri(ir(1:min(10,numel(ir)))); re=table(repmat({'Regeneration sample'},numel(ri),1),t(ri),3.6*v(ri),accel(ri),grade(ri)*180/pi,PtractionBattery(ri),SOC(ri),'VariableNames',events.Properties.VariableNames); events=[events;re]; end
writetable(events,fullfile(outDir,'EV_energy_events.csv'));

meta=struct('schemaVersion',2,'dataSource',dataSource,'cycleLabel',char(cycleLabel),'cycleFile',char(cycleFile), ...
 'dt_s',dt,'distance_km',distance_km,'netBatteryEnergy_kWh',netEnergy_kWh,'kWhPer100km',consumption, ...
 'finalSOC',SOC(end),'initialSOC',P.initialSOC,'estimatedRange_km',rangeEstimate,'socClipped',socClipped, ...
 'regenRecoveryFactor_source','assumed','rotationalInertiaFactor_source','assumed','regenMaxPower_W_source','assumed', ...
 'regenMinSpeed_mps_source','assumed','auxPower_W_source','assumed','parameters',P,'parameterSources',P.parameterSources, ...
 'lateralModelStatus',char(getLateralStatus(hasCurvature)));
fid=fopen(fullfile(outDir,'EV_run_meta.json'),'w'); if fid<0, error('Cannot write metadata JSON in %s',outDir); end
fwrite(fid,jsonencode(meta,'PrettyPrint',true),'char'); fclose(fid);

R=struct('time_s',t,'results',results,'ledger',ledgerCategory,'ledgerEnergy_kWh',ledger_kWh, ...
 'events',events,'meta',meta,'outputFolder',outDir);
fprintf('Schema v2 run saved to %s | %.3f km | %.3f kWh | SOC %.1f%%\n',outDir,distance_km,netEnergy_kWh,100*SOC(end));
end

function v=getp(P,name,defaultValue)
if isfield(P,name), v=P.(name); else, v=defaultValue; end
end

function s=getLateralStatus(hasCurvature)
if hasCurvature, s="linear bicycle estimate enabled; tire-slip loss depends on supplied parameters";
else, s="no curvature supplied; lateral force/loss outputs are zero"; end
end
