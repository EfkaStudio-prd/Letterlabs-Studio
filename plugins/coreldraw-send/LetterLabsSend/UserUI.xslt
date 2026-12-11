<?xml version="1.0"?>
<!--
LetterLabs Send - adds the docker command to the Window > Dockers menu.
Template source: bonus630/DockerTemplateX7 (MIT), same mechanism as CorelDRAW add-ons.
-->
<xsl:stylesheet version="1.0"
                xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
                xmlns:frmwrk="Corel Framework Data"
                exclude-result-prefixes="frmwrk">
  <xsl:output method="xml" encoding="UTF-8" indent="yes"/>

  <frmwrk:uiconfig>
    <frmwrk:compositeNode xPath="/uiConfig/commandBars/commandBarData[@guid='3eaa9bbe-28fd-4672-9128-02974ee96332']"/>
    <frmwrk:compositeNode xPath="/uiConfig/frame"/>
  </frmwrk:uiconfig>

  <xsl:template match="node()|@*">
    <xsl:copy>
      <xsl:apply-templates select="node()|@*"/>
    </xsl:copy>
  </xsl:template>

  <xsl:template match="commandBarData[@guid='3eaa9bbe-28fd-4672-9128-02974ee96332']/menu">
    <xsl:copy>
      <xsl:apply-templates select="node()|@*"/>
      <xsl:if test="not(./item[@guidRef='bea819d9-5290-455f-a1a3-4ed1a05ea9e0'])">
        <item guidRef="bea819d9-5290-455f-a1a3-4ed1a05ea9e0"/>
      </xsl:if>
    </xsl:copy>
  </xsl:template>
</xsl:stylesheet>
