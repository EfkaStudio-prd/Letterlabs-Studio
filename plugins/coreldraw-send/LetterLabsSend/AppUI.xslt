<?xml version="1.0"?>
<!--
LetterLabs Send - defines the docker and its WPF host.
Template source: bonus630/DockerTemplateX7 (MIT), same mechanism as CorelDRAW add-ons.
-->
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:frmwrk="Corel Framework Data">
  <xsl:output method="xml" encoding="UTF-8" indent="yes"/>

  <frmwrk:uiconfig>
    <frmwrk:applicationInfo userConfiguration="true" />
  </frmwrk:uiconfig>

  <xsl:template match="node()|@*">
    <xsl:copy>
      <xsl:apply-templates select="node()|@*"/>
    </xsl:copy>
  </xsl:template>

  <xsl:template match="uiConfig/items">
    <xsl:copy>
      <xsl:apply-templates select="node()|@*"/>

      <!-- Toolbar/menu button that toggles the docker -->
      <itemData guid="bea819d9-5290-455f-a1a3-4ed1a05ea9e0" noBmpOnMenu="true"
                type="checkButton"
                check="*Docker('a59375c1-ca11-48da-8bee-39e59ac1dc9e')"
                dynamicCategory="2cc24a3e-fe24-4708-9a74-9c75406eebcd"
                userCaption="LetterLabs Send"
                enable="true"/>

      <!-- WPF control loaded from the Addons folder -->
      <itemData guid="e5b24563-3cda-4828-beb4-cf94d9741c16"
                type="wpfhost"
                hostedType="Addons\LetterLabsSend\LetterLabsSend.dll,LetterLabsSend"
                enable="true"/>
    </xsl:copy>
  </xsl:template>

  <xsl:template match="uiConfig/dockers">
    <xsl:copy>
      <xsl:apply-templates select="node()|@*"/>

      <dockerData guid="a59375c1-ca11-48da-8bee-39e59ac1dc9e"
                  userCaption="LetterLabs Send"
                  wantReturn="true"
                  focusStyle="noThrow">
        <container>
          <item dock="fill" margin="0,0,0,0" guidRef="e5b24563-3cda-4828-beb4-cf94d9741c16"/>
        </container>
      </dockerData>
    </xsl:copy>
  </xsl:template>
</xsl:stylesheet>
