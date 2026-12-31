IF OBJECT_ID(N'dbo.NumuneTakip', N'U') IS NULL
CREATE TABLE dbo.NumuneTakip (
  CompanyId INT NOT NULL, SiparisId INT NOT NULL,
  VerilmeTarihi DATE NULL, BeklenenTarih DATE NULL, GeriAlinmaTarihi DATE NULL, Notlar NVARCHAR(500) NULL,
  PRIMARY KEY (CompanyId, SiparisId)
);
