%% Kiyakli and Solmaz EV longitudinal model (MATLAB implementation)
% Implements the paper's described structure:
% drive-cycle tracking -> road-load forces -> motor/final-drive -> battery/SOC
% This is an educational reconstruction, not an exact reproduction. The paper
% does not report all motor maps, vehicle geometry, drivetrain ratios, or
% battery parameters needed to reproduce its Simulink model exactly.
%
% To use a drive cycle, place drive_cycle.csv in the Current Folder with:
%   columns: time_s, speed_kmh, optional grade_deg, auxPower_W,
%   lateralLoss_W, curvature_1pm. Curvature enables an approximate lateral model.
% Numeric data only, no header row. If absent, a clearly illustrative short
% test cycle is used. Do not report the illustrative cycle as NEDC or WLTP.

clear; clc; close all;

%% 1) Paper-based vehicle parameters and clearly identified assumptions
P.mass_kg = 1320;                 % paper Table 7/8 reference vehicle mass
P.Cd = 0.29;                      % paper Table 8 reference value
P.Crr = 0.013;                    % paper asphalt/concrete value, Table 3
P.rho_air = 1.225;                % assumed standard air density, kg/m^3
P.frontalArea_m2 = 2.2;           % ASSUMPTION: not specified in extracted paper text
P.wheelRadius_m = 0.31;           % ASSUMPTION: replace with paper vehicle data
P.finalDriveRatio = 9.0;          % ASSUMPTION: replace with paper differential ratio
P.eta_finalDrive = 0.95;          % ASSUMPTION: constant efficiency
P.eta_motor = 0.90;               % ASSUMPTION: constant efficiency, no map available
P.useMotorEfficiencyMap = false;  % set true when motor_efficiency_map.csv is supplied
P.motorEfficiencyMapFile = 'motor_efficiency_map.csv';
P.eta_inverter = 0.96;            % ASSUMPTION: constant efficiency
P.maxMotorTorque_Nm = 220;        % ASSUMPTION: approximate limit, replace with TM4 curve
P.maxMotorPower_W = 80000;        % ASSUMPTION: approximate limit, replace with motor data
P.maxMotorSpeed_rpm = 10000;      % ASSUMPTION: replace with motor data
P.maxBrakeForce_N = 9000;         % ASSUMPTION: total service-brake limit
P.regenRecoveryFactor = 0.30;     % assumed recovered share; paper mentions 30% regen gain
P.batteryCapacity_kWh = 30;       % ASSUMPTION: editable usable-energy capacity
P.initialSOC = 1.0;               % initial SOC fraction
P.auxPower_W = 0;                 % adjustable auxiliary load, W
P.g = 9.81;
% Only required for a cycle with nonzero curvature_1pm; replace with real data.
P.cgToFrontAxle_m = NaN; P.cgToRearAxle_m = NaN;
P.corneringStiffnessFront_Nprad = NaN; P.corneringStiffnessRear_Nprad = NaN;

% Optional motor map CSV columns: motor_speed_rpm, motor_torque_Nm, efficiency.
% Efficiency values may be fractions (0.90) or percentages (90).
motorMap = [];
if P.useMotorEfficiencyMap
    if ~isfile(P.motorEfficiencyMapFile)
        error('Motor efficiency map enabled, but %s was not found.',P.motorEfficiencyMapFile);
    end
    motorMap = readmatrix(P.motorEfficiencyMapFile);
    motorMap = motorMap(all(isfinite(motorMap(:,1:3)),2),1:3);
    if isempty(motorMap), error('Motor efficiency map contains no numeric data.'); end
    if max(motorMap(:,3)) > 1.5, motorMap(:,3)=motorMap(:,3)/100; end
    motorMap(:,3)=min(0.99,max(0.50,motorMap(:,3)));
    etaMap = scatteredInterpolant(motorMap(:,1),motorMap(:,2),motorMap(:,3),'linear','nearest');
end

%% 2) Load drive cycle or create an illustrative test input
cycleFile = 'drive_cycle.csv';
if isfile(cycleFile)
    raw = readmatrix(cycleFile);
    raw = raw(all(isfinite(raw(:,1:min(2,size(raw,2)))),2),:);
    tIn = raw(:,1);
    vIn = raw(:,2) / 3.6;         % CSV speed is km/h; convert once to m/s
    if size(raw,2) >= 3
        gradeIn = deg2rad(raw(:,3));
    else
        gradeIn = zeros(size(tIn));
    end
    if size(raw,2) >= 4, auxIn = raw(:,4); else, auxIn = P.auxPower_W*ones(size(tIn)); end
    if size(raw,2) >= 5, lateralLossIn = raw(:,5); else, lateralLossIn = zeros(size(tIn)); end
    if size(raw,2) >= 6, curvatureIn = raw(:,6); else, curvatureIn = zeros(size(tIn)); end
    curvatureIn(~isfinite(curvatureIn))=0;
    cycleLabel = 'Imported drive cycle';
else
    % Demonstration input only, not NEDC/WLTP. Linear speed ramps, km/h.
    dtDemo = 1;
    tIn = (0:dtDemo:180)';
    vIn_kmh = zeros(size(tIn));
    for k = 1:numel(tIn)
        s = tIn(k);
        if s < 20
            vIn_kmh(k) = 1.5*s;
        elseif s < 50
            vIn_kmh(k) = 30;
        elseif s < 70
            vIn_kmh(k) = 30 - 1.5*(s-50);
        elseif s < 100
            vIn_kmh(k) = 0;
        elseif s < 125
            vIn_kmh(k) = 1.6*(s-100);
        elseif s < 155
            vIn_kmh(k) = 40;
        else
            vIn_kmh(k) = max(0,40 - 1.6*(s-155));
        end
    end
    vIn = vIn_kmh / 3.6;
    gradeIn = zeros(size(tIn));
    auxIn = P.auxPower_W*ones(size(tIn));
    lateralLossIn = zeros(size(tIn));
    curvatureIn = zeros(size(tIn));
    cycleLabel = 'Illustrative test cycle (not NEDC/WLTP)';
    warning('drive_cycle.csv not found. Running illustrative test cycle.');
end

% Validate and resample uniformly for a stable discrete simulation.
tIn = tIn(:); vIn = vIn(:); gradeIn = gradeIn(:);
auxIn=auxIn(:); lateralLossIn=lateralLossIn(:); curvatureIn=curvatureIn(:);
[tIn, order] = sort(tIn); vIn = vIn(order); gradeIn = gradeIn(order);
auxIn=auxIn(order); lateralLossIn=lateralLossIn(order); curvatureIn=curvatureIn(order);
[tIn, uniqueIdx] = unique(tIn, 'stable'); vIn = vIn(uniqueIdx); gradeIn = gradeIn(uniqueIdx);
auxIn=auxIn(uniqueIdx); lateralLossIn=lateralLossIn(uniqueIdx); curvatureIn=curvatureIn(uniqueIdx);
if numel(tIn) < 2 || tIn(1) < 0 || any(diff(tIn) <= 0)
    error('Drive-cycle time must contain at least two increasing, nonnegative samples.');
end
dt = median(diff(tIn));
t = (tIn(1):dt:tIn(end))';
vRef = interp1(tIn, vIn, t, 'linear');
grade = interp1(tIn, gradeIn, t, 'linear');
auxPower = interp1(tIn, auxIn, t, 'linear');
lateralLossPower = interp1(tIn, lateralLossIn, t, 'linear');
curvature = interp1(tIn, curvatureIn, t, 'linear');
hasCurvature=any(abs(curvature)>1e-10);
if hasCurvature
    req={'cgToFrontAxle_m','cgToRearAxle_m','corneringStiffnessFront_Nprad','corneringStiffnessRear_Nprad'};
    for q=1:numel(req)
        f=req{q};
        if ~isfinite(P.(f)) || P.(f)<=0, error('Curvature present; set positive P.%s from vehicle/tire data.',f); end
    end
end
N = numel(t);

%% 3) Initialize forward vehicle model and driver controller
v = zeros(N,1);                  % actual vehicle speed, m/s
accel = zeros(N,1);
Froll = zeros(N,1); Fdrag = zeros(N,1); Fgrade = zeros(N,1);
Fdrive = zeros(N,1); Fbrake = zeros(N,1); Ftractive = zeros(N,1);
Pwheel = zeros(N,1); Pmotor = zeros(N,1); Pbattery = zeros(N,1);
PtractionBattery=zeros(N,1); Paux=zeros(N,1); Plat=zeros(N,1);
yawRate=zeros(N,1); lateralAccel=zeros(N,1); FyFront=zeros(N,1); FyRear=zeros(N,1); PlatTire=zeros(N,1);
Proll=zeros(N,1); Paero=zeros(N,1); Pgrade=zeros(N,1); Pinertia=zeros(N,1);
Tmotor = zeros(N,1); motorRPM = zeros(N,1);
etaMotorSignal = P.eta_motor*ones(N,1);
SOC = zeros(N,1); SOC(1) = P.initialSOC;

% Basic PID driver parameters. These are tuning assumptions, not paper values.
Kp = 0.8; Ki = 0.025; Kd = 0.05;
maxAccelCmd = 1.8;                % m/s^2
maxDecelCmd = -2.5;               % m/s^2
integralError = 0;
previousError = 0;

%% 4) Run discrete-time forward simulation
for k = 1:N-1
    % Driver PID tracks the reference cycle using actual vehicle speed.
    err = vRef(k) - v(k);
    integralError = integralError + err*dt;
    derivativeError = (err - previousError)/dt;
    previousError = err;
    aCmd = Kp*err + Ki*integralError + Kd*derivativeError;
    aCmd = min(max(aCmd, maxDecelCmd), maxAccelCmd);

    % Road-load terms, opposing motion except grade follows signed slope.
    direction = sign(v(k));
    if direction == 0, direction = 1; end
    Froll(k) = P.mass_kg*P.g*P.Crr*cos(grade(k))*direction;
    Fdrag(k) = 0.5*P.rho_air*P.Cd*P.frontalArea_m2*v(k)*abs(v(k));
    Fgrade(k) = P.mass_kg*P.g*sin(grade(k));
    Fresist = Froll(k) + Fdrag(k) + Fgrade(k);
    Pinertia(k)=P.mass_kg*aCmd*v(k); Proll(k)=Froll(k)*v(k);
    Paero(k)=Fdrag(k)*v(k); Pgrade(k)=Fgrade(k)*v(k);
    yawRate(k)=v(k)*curvature(k);
    lateralAccel(k)=v(k)*yawRate(k);
    if hasCurvature
        L=P.cgToFrontAxle_m+P.cgToRearAxle_m;
        FyFront(k)=P.mass_kg*lateralAccel(k)*P.cgToRearAxle_m/L;
        FyRear(k)=P.mass_kg*lateralAccel(k)*P.cgToFrontAxle_m/L;
        PlatTire(k)=v(k)*(FyFront(k)^2/P.corneringStiffnessFront_Nprad + FyRear(k)^2/P.corneringStiffnessRear_Nprad);
    end

    % Required tractive force to follow controller-requested acceleration.
    Frequest = P.mass_kg*aCmd + Fresist;
    wheelOmega = max(v(k)/P.wheelRadius_m, 0);
    motorOmega = wheelOmega*P.finalDriveRatio;
    motorRPM(k) = motorOmega*60/(2*pi);

    % Motor torque and power envelope. Torque is capped by speed and power.
    torqueLimit = P.maxMotorTorque_Nm;
    if motorRPM(k) >= P.maxMotorSpeed_rpm
        torqueLimit = 0;
    elseif motorOmega > 1
        torqueLimit = min(torqueLimit, P.maxMotorPower_W/motorOmega);
    end
    maxWheelDriveForce = torqueLimit*P.finalDriveRatio*P.eta_finalDrive / P.wheelRadius_m;
    maxWheelDriveForce = max(0, maxWheelDriveForce);

    if Frequest >= 0
        Fdrive(k) = min(Frequest, maxWheelDriveForce);
        Fbrake(k) = 0;
    else
        Fdrive(k) = 0;
        Fbrake(k) = -min(-Frequest, P.maxBrakeForce_N);
    end
    Ftractive(k) = Fdrive(k) + Fbrake(k);

    % Actual longitudinal acceleration and speed integration.
    accel(k) = (Ftractive(k) - Fresist)/P.mass_kg;
    v(k+1) = max(0, v(k) + accel(k)*dt);

    % Motor power and battery power. During braking, only the configured
    % share is assigned to regenerative motor braking; the rest is friction.
    if Fdrive(k) > 0
        Tmotor(k) = (Fdrive(k)*P.wheelRadius_m) / ...
            max(P.finalDriveRatio*P.eta_finalDrive, eps);
        Pmotor(k) = Tmotor(k)*motorOmega;
        Pwheel(k) = Fdrive(k)*v(k);
        etaMotorNow = P.eta_motor;
        if P.useMotorEfficiencyMap
            etaMotorNow = etaMap(motorRPM(k),abs(Tmotor(k)));
        end
        etaMotorSignal(k)=etaMotorNow;
        PtractionBattery(k) = Pmotor(k) / max(etaMotorNow*P.eta_inverter, eps);
    elseif Fbrake(k) < 0
        regenForce = P.regenRecoveryFactor*Fbrake(k); % negative motor braking force
        Tmotor(k) = regenForce*P.wheelRadius_m*P.eta_finalDrive / ...
            max(P.finalDriveRatio, eps);
        Pmotor(k) = Tmotor(k)*motorOmega;             % negative mechanical power
        Pwheel(k) = Fbrake(k)*v(k);
        etaMotorNow = P.eta_motor;
        if P.useMotorEfficiencyMap
            etaMotorNow = etaMap(motorRPM(k),abs(Tmotor(k)));
        end
        etaMotorSignal(k)=etaMotorNow;
        PtractionBattery(k) = Pmotor(k)*etaMotorNow*P.eta_inverter;
    end
    Paux(k)=max(0,auxPower(k));
    Plat(k)=max(0,lateralLossPower(k))+PlatTire(k);
    Pbattery(k)=PtractionBattery(k)+Paux(k)+Plat(k);
    energy_kWh = Pbattery(k)*dt/3.6e6;
    SOC(k+1) = min(1, max(0, SOC(k) - energy_kWh/P.batteryCapacity_kWh));
end

% Final sample diagnostics
Froll(end) = Froll(end-1); Fdrag(end) = Fdrag(end-1); Fgrade(end) = Fgrade(end-1);
motorRPM(end) = motorRPM(end-1); Tmotor(end) = Tmotor(end-1);
Pwheel(end) = Pwheel(end-1); Pmotor(end) = Pmotor(end-1); Pbattery(end) = Pbattery(end-1);
PtractionBattery(end)=PtractionBattery(end-1); Paux(end)=Paux(end-1); Plat(end)=Plat(end-1);
yawRate(end)=yawRate(end-1); lateralAccel(end)=lateralAccel(end-1); FyFront(end)=FyFront(end-1); FyRear(end)=FyRear(end-1); PlatTire(end)=PlatTire(end-1);
Proll(end)=Proll(end-1); Paero(end)=Paero(end-1); Pgrade(end)=Pgrade(end-1); Pinertia(end)=Pinertia(end-1);
Fdrive(end) = Fdrive(end-1); Fbrake(end) = Fbrake(end-1);
Ftractive(end) = Ftractive(end-1); accel(end) = accel(end-1);

%% 5) Summary metrics
actualDistance_km = trapz(t, v)/1000;
batteryEnergy_kWh = trapz(t, Pbattery)/3.6e6;
if actualDistance_km > 0
    consumption_kWh100km = batteryEnergy_kWh/actualDistance_km*100;
else
    consumption_kWh100km = NaN;
end
usableEnergy_kWh = P.batteryCapacity_kWh*P.initialSOC;
if consumption_kWh100km > 0
    estimatedRange_km = usableEnergy_kWh/(consumption_kWh100km/100);
else
    estimatedRange_km = Inf;
end

fprintf('\nEV model results: %s\n', cycleLabel);
fprintf('Reference-cycle distance: %.2f km\n', trapz(t,vRef)/1000);
fprintf('Simulated distance: %.2f km\n', actualDistance_km);
fprintf('Final SOC: %.2f %%\n', 100*SOC(end));
fprintf('Net battery energy: %.2f kWh\n', batteryEnergy_kWh);
fprintf('Energy consumption: %.2f kWh/100 km\n', consumption_kWh100km);
fprintf('Estimated range from assumed battery: %.1f km\n', estimatedRange_km);
fprintf('Peak motor speed: %.0f rpm\n', max(motorRPM));
fprintf('Peak motor torque: %.1f Nm\n', max(Tmotor));
fprintf('Recovered battery energy: %.3f kWh\n',max(0,-trapz(t,min(PtractionBattery,0))/3.6e6));

% Explainable energy ledger. Force-work terms are signed physical contributions.
ledgerCategory = {'Rolling resistance';'Aerodynamic drag';'Positive grade work'; ...
    'Positive acceleration work';'Auxiliary load';'External lateral-loss input';'Estimated lateral tire-slip loss'; ...
    'Recovered regenerative energy';'Net battery energy'};
ledgerEnergy_kWh = [trapz(t,max(Proll,0)); trapz(t,max(Paero,0)); ...
    trapz(t,max(Pgrade,0)); trapz(t,max(Pinertia,0)); trapz(t,Paux); ...
    trapz(t,max(lateralLossPower,0)); trapz(t,PlatTire); -trapz(t,min(PtractionBattery,0)); trapz(t,Pbattery)]/3.6e6;
energyLedger = table(ledgerCategory,ledgerEnergy_kWh,'VariableNames',{'category','energy_kWh'});
writetable(energyLedger,'EV_energy_ledger.csv');

% Event log for webpage drill-down: highest demand and regeneration samples.
nDraw=min(10,N); [~,drawOrder]=sort(Pbattery,'descend'); drawIdx=drawOrder(1:nDraw);
drawEvents=table(repmat({'High battery demand'},nDraw,1),t(drawIdx),3.6*v(drawIdx), ...
    accel(drawIdx),grade(drawIdx)*180/pi,Pbattery(drawIdx),SOC(drawIdx), ...
    'VariableNames',{'eventType','time_s','speed_kmh','acceleration_mps2','grade_deg','batteryPower_W','SOC_fraction'});
regenIdx=find(PtractionBattery<0);
if ~isempty(regenIdx)
    [~,regenOrder]=sort(PtractionBattery(regenIdx),'ascend');
    regenIdx=regenIdx(regenOrder(1:min(10,numel(regenOrder))));
    regenEvents=table(repmat({'Regeneration'},numel(regenIdx),1),t(regenIdx),3.6*v(regenIdx), ...
        accel(regenIdx),grade(regenIdx)*180/pi,PtractionBattery(regenIdx),SOC(regenIdx), ...
        'VariableNames',drawEvents.Properties.VariableNames);
    eventLog=[drawEvents;regenEvents];
else
    eventLog=drawEvents;
end
writetable(eventLog,'EV_energy_events.csv');

results=table(t,3.6*vRef,3.6*v,grade*180/pi,accel,Froll,Fdrag,Fgrade,Pinertia,motorRPM,Tmotor,etaMotorSignal,Pwheel,Pmotor,PtractionBattery,Paux,lateralLossPower,curvature,yawRate,lateralAccel,FyFront,FyRear,PlatTire,Plat,Pbattery,SOC, ...
 'VariableNames',{'time_s','targetSpeed_kmh','vehicleSpeed_kmh','grade_deg','acceleration_mps2','rollingForce_N','aeroForce_N','gradeForce_N','inertiaPower_W','motorSpeed_rpm','motorTorque_Nm','motorEfficiency','wheelPower_W','motorPower_W','tractionBatteryPower_W','auxPower_W','lateralLossInput_W','curvature_1pm','yawRate_radps','lateralAccel_mps2','frontLateralForce_N','rearLateralForce_N','lateralTireLoss_W','totalLateralLoss_W','batteryPower_W','SOC_fraction'});
writetable(results,'EV_model_output.csv');
fprintf('Time series exported to EV_model_output.csv\n');
fprintf('Energy ledger and event log exported for webpage use.\n');

%% 6) Plots for reporting
figure('Name','EV Model - Speed and Forces','Color','w');
subplot(2,1,1);
plot(t,3.6*vRef,'k--','LineWidth',1.2); hold on;
plot(t,3.6*v,'b','LineWidth',1.3); grid on;
ylabel('Speed (km/h)'); xlabel('Time (s)');
legend('Drive-cycle target','Simulated vehicle','Location','best');
title(cycleLabel,'Interpreter','none');
subplot(2,1,2);
plot(t,Froll,'LineWidth',1.1); hold on;
plot(t,Fdrag,'LineWidth',1.1); plot(t,Fgrade,'LineWidth',1.1);
plot(t,Ftractive,'k','LineWidth',1.2); grid on;
ylabel('Force (N)'); xlabel('Time (s)');
legend('Rolling','Aerodynamic','Grade','Applied traction/braking','Location','best');

figure('Name','EV Model - Powertrain and Battery','Color','w');
subplot(3,1,1); plot(t,motorRPM,'LineWidth',1.2); grid on;
ylabel('Motor speed (rpm)');
subplot(3,1,2); plot(t,Pbattery/1000,'LineWidth',1.2); grid on;
ylabel('Battery power (kW)');
subplot(3,1,3); plot(t,100*SOC,'LineWidth',1.2); grid on;
ylabel('SOC (%)'); xlabel('Time (s)');

%% Interpretation note
% Before using results in a report, replace assumed motor/vehicle/battery
% parameters with verified values and use the actual NEDC/WLTP time-speed data.
% The source paper's reported results are comparison references, not guaranteed
% outputs of this reconstruction because its full parameter set and maps are
% not available in the article text/figures.







